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
  intakeMonths: ["Jan"],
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

test("keeps nationality-eligible courses when preference filters would empty the list", () => {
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
  assert.equal(selected.length, 2);
  assert.deepEqual(selected.map((item) => item.id).sort((a, b) => a - b), [1, 2]);
});

test("prefers study-level matches before falling back to the full eligible set", () => {
  const rows = [
    row({ id: 1, level: 3, amount: 27100, institution: "private" }),
    row({ id: 2, level: 4, amount: 80205, institution: "private", uni_id: 11 }),
  ];
  const selected = selectEligiblePathwayCourses(rows, {
    characterId: 64,
    studyLevel: 3,
    budget: 1,
    malaysian: 1,
    uniType: 2,
  });
  assert.deepEqual(selected.map((item) => item.id), [1]);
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
  assert.deepEqual(selected.map((item) => item.id), [3, 1]);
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
  assert.deepEqual(selected.map((item) => item.id), [1]);
});

test("budgetMax maps pathway budget choices to fee caps", () => {
  assert.equal(budgetMax(1), 20000);
  assert.equal(budgetMax(5), 100000);
  assert.equal(budgetMax(undefined), null);
});
