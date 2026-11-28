import assert from "node:assert/strict";
import { test } from "node:test";
import {
  estimatePtptn,
  ptptnCourseFeePreview,
  ptptnFeeBalance,
  ptptnEntryCheck,
  ptptnIncomeTier,
  ptptnInstitution,
  ptptnPathwayLoanBands,
  ptptnRateOptions,
  ptptnSemesterStatus,
  ptptnStudyMode,
} from "../src/lib/pathwayPtptn.ts";

const course = (level, institution = "private", title = "", institutionName = "Example University") => ({
  level, institution, title, institutionName, domestic: true, months: 36,
});
const applicant = {
  mode: "fullTime", verifiedRate: "", malaysian: true, age: 45, grossIncome: 8000,
  str: false, hasAph: false, hasSspn: true, hasOffer: true, registered: true,
  hasSemesterRemaining: true, priorLoan: "none", localStudy: true,
};
const estimate = (selected, changes = {}) => estimatePtptn({ ...applicant, ...changes, course: selected });

test("maps Pathway360 income options onto the three published loan tiers", () => {
  assert.equal(ptptnIncomeTier(1), 0);
  assert.equal(ptptnIncomeTier(2), 1);
  assert.equal(ptptnIncomeTier(3), 2);
  assert.equal(ptptnIncomeTier(undefined), null);
  const diploma = ptptnPathwayLoanBands(3, 3);
  assert.deepEqual(
    diploma.map((band) => band.annual[ptptnIncomeTier(1)]),
    [6800, 4750],
  );
  assert.deepEqual(
    diploma.map((band) => band.annual[ptptnIncomeTier(2)]),
    [5100, 3560],
  );
  assert.deepEqual(
    diploma.map((band) => band.annual[ptptnIncomeTier(3)]),
    [3400, 2380],
  );
});

test("uses the published amounts across all full-time tiers", () => {
  const rows = [
    [course(3, "communityCollege"), "", [4750, 3560, 2380]],
    [course(4, "university"), "publicScience", [6650, 4990, 3330]],
    [course(4, "university"), "publicArts", [6180, 4630, 3090]],
    [course(5, "university"), "", [9500, 7130, 4750]],
    [course(6, "university"), "", [24700, 18530, 12350]],
    [course(13, "university"), "", [5700, 4280, 2850]],
    [course(1, "private", "Foundation", "Multimedia University (MMU)"), "", [6800, 5100, 3400]],
    [course(3), "privateDiploma", [6800, 5100, 3400]],
    [course(3), "privateHealthDiploma", [12750, 9560, 6380]],
    [course(4), "privateScience", [14030, 10520, 7010]],
    [course(4), "privateArts", [13600, 10200, 6800]],
    [course(4), "privateHealth", [17000, 12750, 8500]],
    [course(4), "privateMedicine", [50000, 37500, 30000]],
  ];
  for (const [programme, verifiedRate, amounts] of rows) {
    const results = [
      estimate(programme, { verifiedRate, str: true }),
      estimate(programme, { verifiedRate }),
      estimate(programme, { verifiedRate, grossIncome: 8000.01 }),
    ];
    assert.deepEqual(results.map((result) => result.annual), amounts, verifiedRate || programme.level);
    assert.ok(results.every((result) => result.blockers.length === 0 && result.pending.length === 0));
  }
});

test("applies the income deduction to the eligibility cap and uses gross income for the award tier", () => {
  const diploma = course(3, "polytechnic");
  const atCap = estimate(diploma, { grossIncome: 50750, dependants: 3 });
  assert.equal(atCap.adjusted, 50000);
  assert.equal(atCap.annual, 2380);
  assert.deepEqual(atCap.pending, []);
  const overCap = estimate(diploma, { grossIncome: 50750.01, dependants: 3, str: true });
  assert.equal(overCap.annual, undefined);
  assert.deepEqual(overCap.blockers, ["income"]);
  assert.equal(estimate(diploma, { grossIncome: 8100, dependants: 1 }).tier, 2);
  assert.deepEqual(estimate(diploma, { grossIncome: 8000, guardianGrossIncome: 50251, dependants: 1 }).blockers, ["income"]);
  assert.equal(estimate(diploma, { grossIncome: undefined, incomeAtMost8000: true }).annual, 3560);
  assert.ok(estimate(diploma, { grossIncome: undefined, incomeAtMost8000: false }).pending.includes("income"));
  assert.equal(estimate(diploma, { str: undefined }).annual, undefined);
  assert.deepEqual(estimate(diploma, { str: undefined }).possibleAnnual, [3560, 4750]);
  assert.deepEqual(estimate(diploma, { grossIncome: undefined }).possibleAnnual, [2380, 3560]);
  assert.equal(estimate(diploma, { age: 46, str: undefined }).possibleAnnual, undefined);
});

test("checks personal and programme requirements independently of the rate", () => {
  const diploma = course(3, "university");
  const blocked = estimate(diploma, {
    malaysian: false, age: 46, hasAph: true, registered: false, hasSemesterRemaining: false,
    priorLoan: "sameOrLowerOutstanding", localStudy: false,
  });
  assert.equal(blocked.annual, undefined);
  assert.deepEqual(blocked.blockers, ["citizenship", "age", "aph", "registration", "remaining", "priorLoan", "overseas"]);
  const conditional = estimate(diploma, { registered: undefined, hasOffer: false, hasSspn: false, priorLoan: "sameOrLowerSettled" });
  assert.equal(conditional.annual, 3560);
  assert.deepEqual(conditional.pending, ["sspn", "offer", "registration", "priorLoan"]);
  assert.deepEqual(estimate(diploma, { priorLoan: "higher" }).pending, []);
});

test("recognizes catalogue institutions and checks the private institution restrictions", () => {
  assert.deepEqual([12, 13, 14, 17, 18, 0].map(ptptnInstitution), ["communityCollege", "polytechnic", "university", "private", "private", "unknown"]);
  assert.equal(ptptnRateOptions(course(1), "fullTime").status, "fullTime");
  assert.equal(ptptnRateOptions(course(1, "private", "Foundation", "UNITAR International University"), "fullTime").status, "fullTime");
  const oom = course(4, "private", "Bachelor's degree", "Universiti Terbuka Malaysia (OUM)");
  assert.deepEqual(ptptnRateOptions(oom, "partTime"), { status: "ceiling", amount: 5470 });
  assert.equal(estimate(oom, { mode: "partTime", str: undefined }).annual, 5470);
  assert.equal(ptptnRateOptions(oom, "distance").status, "awaitingRate");
  assert.equal(ptptnRateOptions(course(3), "partTime").status, "unsupportedCourse");
  assert.equal(ptptnRateOptions(course(5), "fullTime").status, "unsupportedCourse");
  assert.equal(ptptnRateOptions(course(3, "university", "Advanced Diploma in Engineering"), "fullTime").status, "awaitingRate");
  assert.equal(ptptnRateOptions({ ...oom, domestic: false }, "fullTime").status, "overseas");
});

test("uses the course title for a provisional category and accepts only categories for its programme level", () => {
  const medicine = course(4, "private", "Bachelor of Medicine and Bachelor of Surgery (MBBS)");
  const provisional = estimate(medicine, { grossIncome: 9000 });
  assert.equal(provisional.annual, 30000);
  assert.deepEqual(provisional.pending, ["rate"]);
  const wrongCategory = estimate(medicine, { grossIncome: 9000, verifiedRate: "publicScience" });
  assert.deepEqual(wrongCategory.pending, ["rate"]);
  const health = estimate(medicine, { grossIncome: 9000, verifiedRate: "privateHealth" });
  assert.equal(health.annual, 8500);
  assert.deepEqual(health.pending, []);
});

test("checks general entry grades and applies the semester GPA threshold independently", () => {
  const spm = { levelId: 1, resultType: 1, grades: ["A+", "B", "C", "D", "E"] };
  assert.deepEqual(ptptnEntryCheck(3, spm), { met: true, provisional: false, count: 3, required: 3 });
  assert.deepEqual(ptptnEntryCheck(1, { ...spm, resultType: 2 }), { met: false, provisional: true, count: 3, required: 5 });
  assert.equal(ptptnEntryCheck(4, { levelId: 3, resultType: 1, grades: ["2.00 & above", "4", "1.67 & above"] })?.met, true);
  assert.equal(ptptnEntryCheck(4, { levelId: 6, cgpa: 2, resultType: 1 })?.met, true);
  assert.equal(ptptnEntryCheck(4, spm), null);
  assert.equal(ptptnSemesterStatus("continuing", 1.99), "held");
  assert.equal(ptptnSemesterStatus("continuing", 2), "gradeMet");
  assert.equal(ptptnSemesterStatus("deferred", 4), "held");
  assert.equal(ptptnSemesterStatus("suspended", 4), "held");
  assert.equal(ptptnSemesterStatus("inactive", 4), "stopped");
  assert.equal(ptptnSemesterStatus("first"), "agreement");
});

test("estimates the balance against the listed programme fee using the full-time tiers and duration", () => {
  const hotelDiploma = { ...course(3, "private", "Diploma in Hotel Management"), months: 24 };
  assert.deepEqual(ptptnCourseFeePreview(hotelDiploma, "fullTime"), { status: "fullTime", annual: [6800, 5100, 3400] });
  assert.deepEqual(ptptnFeeBalance(47600, 24, 3400, 6800), { minimum: 34000, maximum: 40800 });
  assert.deepEqual(ptptnFeeBalance(47600, 24, 6800), { minimum: 34000, maximum: 34000 });
  assert.deepEqual(ptptnFeeBalance(1000, 24, 6800), { minimum: 0, maximum: 0 });
  assert.equal(ptptnFeeBalance(undefined, 24, 6800), undefined);
  assert.equal(ptptnFeeBalance(47600, 0, 6800), undefined);
});

test("keeps part-time ceilings and unconfirmed courses from producing a programme balance", () => {
  const degree = course(4, "private", "Bachelor's degree", "Open University Malaysia");
  assert.equal(ptptnStudyMode(degree.title, "4 years (part-time)"), "partTime");
  assert.equal(ptptnStudyMode("Bachelor's degree (ODL)"), "distance");
  assert.deepEqual(ptptnCourseFeePreview(degree, "partTime"), { status: "ceiling", amount: 5470 });
  assert.deepEqual(ptptnCourseFeePreview(degree, "fullTime"), { status: "fullTime", annual: [17000, 17000, 17000] });
  assert.deepEqual(ptptnCourseFeePreview({ ...degree, domestic: false }, "fullTime"), { status: "overseas" });
  assert.equal(ptptnInstitution(0, "mmu"), "private");
  assert.equal(ptptnInstitution(0, "raffles"), "private");
  assert.equal(ptptnInstitution(0, "bac-iact-reliance"), "private");
  assert.equal(ptptnInstitution(14, "mmu"), "university");
});
