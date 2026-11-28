import assert from "node:assert/strict";
import { test } from "node:test";
import {
  budgetMax,
  selectEligiblePathwayCourses,
} from "../src/lib/pathwayCourseEligibility.ts";

const row = (overrides = {}) => ({
  id: overrides.id ?? 1,
  url_code: "demo",
  name: overrides.name ?? "Demo course",
  uni_name: "Demo Uni",
  uni_logo: "",
  duration: "3 Years",
  intake: "Jan",
  intakeMonths: overrides.intakeMonths ?? ["Jan"],
  ttl_fees: "RM0.00",
  amount: overrides.amount ?? 30000,
  uni_id: overrides.uni_id ?? 10,
  level: overrides.level ?? 3,
  malaysianFlag: overrides.malaysianFlag ?? 1,
  state: overrides.state ?? 9,
  country: overrides.country ?? 129,
  institution: overrides.institution ?? "private",
  ptptn: {
    level: overrides.level ?? 3,
    title: overrides.name ?? "Demo course",
    institution: overrides.institution ?? "private",
    institutionName: "Demo Uni",
    domestic: true,
    months: 36,
  },
});

test("suggests closest fees when nothing fits a tight budget", () => {
  const rows = [
    row({ id: 1, level: 4, amount: 80205, institution: "private" }),
    row({ id: 2, level: 4, amount: 65500, institution: "private", uni_id: 11 }),
  ];
  const selected = selectEligiblePathwayCourses(rows, {
    characterId: 64,
    studyLevel: 3,
    budget: 1,
    malaysian: 1,
    uniType: 2,
    studyPlan: 1,
    states: [12],
  });
  assert.equal(selected.suggested, true);
  assert.deepEqual(selected.rows.map((item) => item.id), [2, 1]);
});

test("prefers study-level matches inside budget before falling back", () => {
  const rows = [
    row({ id: 1, level: 3, amount: 18000, institution: "private" }),
    row({ id: 2, level: 4, amount: 19000, institution: "private", uni_id: 11 }),
  ];
  const selected = selectEligiblePathwayCourses(rows, {
    characterId: 64,
    studyLevel: 3,
    budget: 1,
    malaysian: 1,
    uniType: 1,
  });
  assert.equal(selected.suggested, false);
  assert.deepEqual(selected.rows.map((item) => item.id), [1]);
});

test("applies matching preference filters when they still leave results", () => {
  const rows = [
    row({ id: 1, level: 3, amount: 27100 }),
    row({ id: 2, level: 4, amount: 80205, uni_id: 11 }),
    row({ id: 3, level: 3, amount: 24200, uni_id: 12 }),
  ];
  const selected = selectEligiblePathwayCourses(rows, {
    characterId: 64,
    studyLevel: 3,
    budget: 2,
    malaysian: 1,
    uniType: 1,
  });
  assert.equal(selected.suggested, false);
  assert.deepEqual(selected.rows.map((item) => item.id), [3, 1]);
});

test("excludes courses that fail the nationality hard filter", () => {
  const rows = [
    row({ id: 1, malaysianFlag: 1 }),
    row({ id: 2, malaysianFlag: 0, uni_id: 11 }),
  ];
  const selected = selectEligiblePathwayCourses(rows, {
    characterId: 64,
    malaysian: 1,
  });
  assert.deepEqual(selected.rows.map((item) => item.id), [1]);
});

test("budgetMax maps pathway budget choices to fee caps", () => {
  assert.equal(budgetMax(1), 20000);
  assert.equal(budgetMax(5), 100000);
  assert.equal(budgetMax(6), null);
  assert.equal(budgetMax(7), null);
  assert.equal(budgetMax(undefined), null);
});

test("ranks courses with published fees ahead of zero-amount stubs", () => {
  const rows = [
    row({ id: 1, amount: 0, name: "Diploma in Nursing" }),
    row({ id: 2, amount: 37350, name: "Diploma in Nursing", uni_id: 11 }),
  ];
  const selected = selectEligiblePathwayCourses(rows, {
    characterId: 64,
    studyLevel: 3,
    malaysian: 1,
  });
  assert.deepEqual(selected.rows.map((item) => item.id), [2, 1]);
});

test("does not let RM0 stubs satisfy a budget filter ahead of priced courses", () => {
  const rows = [
    row({ id: 1, amount: 0, name: "Diploma in Nursing" }),
    row({ id: 2, amount: 0, name: "Diploma in Nursing", uni_id: 11 }),
    row({ id: 3, amount: 46200, name: "Diploma in Nursing", uni_id: 12 }),
    row({ id: 4, amount: 70435, name: "Diploma in Nursing", uni_id: 13 }),
  ];
  const selected = selectEligiblePathwayCourses(rows, {
    characterId: 8,
    studyLevel: 3,
    budget: 1,
    malaysian: 1,
    uniType: 1,
  });
  assert.equal(selected.suggested, true);
  assert.deepEqual(selected.rows.map((item) => item.id), [3, 4]);
});

test("hides an unpaid duplicate when the same university already has a priced course", () => {
  const rows = [
    row({ id: 1, amount: 0, name: "Diploma in Nursing", uni_id: 2 }),
    row({ id: 2, amount: 37350, name: "Diploma in Nursing", uni_id: 2 }),
    row({ id: 3, amount: 46200, name: "Diploma in Nursing", uni_id: 12 }),
  ];
  const selected = selectEligiblePathwayCourses(rows, {
    characterId: 8,
    studyLevel: 3,
    malaysian: 1,
  });
  assert.deepEqual(selected.rows.map((item) => item.id), [2, 3]);
});

test("flexible location and no budget still prefer study-level fits", () => {
  const rows = [
    row({ id: 1, level: 3, amount: 45000, state: 1 }),
    row({ id: 2, level: 4, amount: 22000, state: 12, uni_id: 11 }),
    row({ id: 3, level: 3, amount: 38000, state: 10, uni_id: 12 }),
  ];
  const selected = selectEligiblePathwayCourses(rows, {
    characterId: 8,
    studyLevel: 3,
    budget: 7,
    malaysian: 1,
    uniType: 3,
    studyPlan: 4,
    states: [0],
    joiningDate: 5,
  });
  assert.equal(selected.suggested, false);
  assert.deepEqual(selected.rows.map((item) => item.id), [3, 1]);
});

test("preferred intake quarter boosts matching courses", () => {
  const rows = [
    row({ id: 1, amount: 25000, intakeMonths: ["Sep"] }),
    row({ id: 2, amount: 26000, intakeMonths: ["Jan", "May"], uni_id: 11 }),
  ];
  const selected = selectEligiblePathwayCourses(rows, {
    characterId: 8,
    studyLevel: 3,
    budget: 2,
    malaysian: 1,
    uniType: 1,
    joiningDate: 1,
  });
  assert.equal(selected.suggested, false);
  assert.equal(selected.rows[0].id, 2);
});
