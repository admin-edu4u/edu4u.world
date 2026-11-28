import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveScholarshipAward } from "../src/lib/scholarshipAward.ts";

test("eligible mode falls back to workbook max when no grade tiers exist", () => {
  const discounts = [
    {
      sd_desc: "workbook-award-max",
      sd_amt: 10000,
      sd_is_amt: 1,
      sd_percentage: 0,
      sd_count: 0,
      sd_grade: "",
      sd_level_id: 0,
    },
  ];
  const award = resolveScholarshipAward(25000, discounts, {
    mode: "eligible",
    profile: { levelId: 1, gradeIds: [3, 3, 4] },
    grossTotal: 30000,
  });
  assert.equal(award.scholarshipDiscount, 10000);
  assert.equal(award.netTotal, 20000);
  assert.equal(award.eligible, false);
});

test("eligible mode uses grade-matched tiers when present", () => {
  const discounts = [
    {
      sd_desc: "workbook-award-max",
      sd_amt: 20000,
      sd_is_amt: 1,
      sd_percentage: 0,
      sd_count: 0,
      sd_grade: "",
      sd_level_id: 0,
    },
    {
      sd_desc: "merit",
      sd_level_id: 1,
      sd_count: 1,
      sd_grade: 3,
      sd_is_above: 1,
      sd_percentage: 50,
      sd_amt: 0,
      sd_is_amt: 0,
    },
  ];
  const award = resolveScholarshipAward(20000, discounts, {
    mode: "eligible",
    profile: { levelId: 1, gradeIds: [2, 3] },
    grossTotal: 22000,
  });
  assert.equal(award.scholarshipDiscount, 10000);
  assert.equal(award.eligible, true);
});

test("eligible mode prefers the most specific As band over lower bands", () => {
  const discounts = [
    {
      sd_desc: "workbook-award-max",
      sd_amt: 0,
      sd_is_amt: 0,
      sd_percentage: 100,
      sd_count: 0,
      sd_grade: "",
      sd_level_id: 0,
    },
    {
      sd_desc: "workbook-tier:3As 70%",
      sd_level_id: 1,
      sd_count: 3,
      sd_grade: 3,
      sd_is_above: 1,
      sd_percentage: 70,
      sd_amt: 0,
      sd_is_amt: 0,
    },
    {
      sd_desc: "workbook-tier:5As 30%",
      sd_level_id: 1,
      sd_count: 5,
      sd_grade: 3,
      sd_is_above: 1,
      sd_percentage: 30,
      sd_amt: 0,
      sd_is_amt: 0,
    },
  ];
  const award = resolveScholarshipAward(30000, discounts, {
    mode: "eligible",
    profile: { levelId: 1, gradeIds: [2, 2, 2, 2, 2] },
    grossTotal: 30000,
  });
  assert.equal(award.scholarshipDiscount, 9000);
  assert.equal(award.eligible, true);
});

test("eligible mode stays zero when grade tiers exist but profile does not qualify", () => {
  const discounts = [
    {
      sd_desc: "workbook-award-max",
      sd_amt: 20000,
      sd_is_amt: 1,
      sd_percentage: 0,
      sd_count: 0,
      sd_grade: "",
      sd_level_id: 0,
    },
    {
      sd_desc: "merit",
      sd_level_id: 1,
      sd_count: 5,
      sd_grade: 1,
      sd_is_above: 0,
      sd_percentage: 50,
      sd_amt: 0,
      sd_is_amt: 0,
    },
  ];
  const award = resolveScholarshipAward(20000, discounts, {
    mode: "eligible",
    profile: { levelId: 1, gradeIds: [4, 5] },
    grossTotal: 22000,
  });
  assert.equal(award.scholarshipDiscount, 0);
  assert.equal(award.eligible, false);
});
