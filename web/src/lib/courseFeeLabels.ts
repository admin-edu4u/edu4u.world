/** Fixed course fee names stored in English in `course_fees.cf_name`. */
const FEE_LABEL_KEYS: Record<string, string> = {
  "application fee": "feeApplication",
  "registration fee": "feeRegistration",
  "resource fee": "feeResource",
  deposit: "feeDeposit",
  "library deposit": "feeLibraryDeposit",
  "caution fee": "feeCaution",
  "admission fee": "feeAdmission",
  "security deposit": "feeSecurityDeposit",
  insurance: "feeInsurance",
  "orientation fee": "feeOrientation",
  "miscellaneous fee": "feeMiscellaneous",
  "exam fee": "feeExam",
  "administrative fee": "feeAdministrative",
  "lab fee": "feeLab",
  "lab/studio fee": "feeLabStudio",
  "science lab fee": "feeScienceLab",
  "material fee": "feeMaterial",
  "tuition deposit": "feeTuitionDeposit",
};

/** Admin-toggleable fixed fees written with these canonical English names. */
export const FIXED_COURSE_FEES = [
  { key: "registration", name: "Registration Fee", labelKey: "feeRegistration" },
  { key: "resource", name: "Resource Fee", labelKey: "feeResource" },
] as const;

export type FixedCourseFeeKey = (typeof FIXED_COURSE_FEES)[number]["key"];

function normalizeFeeName(name: string) {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

export function courseFeeLabelKey(name: string): string | null {
  return FEE_LABEL_KEYS[normalizeFeeName(name)] || null;
}

export function isFixedCourseFeeName(name: string, canonical: string) {
  return normalizeFeeName(name) === normalizeFeeName(canonical);
}

export function translateCourseFeeLabel(name: string, t: (key: string) => string) {
  const key = courseFeeLabelKey(name);
  return key ? t(key) : name;
}
