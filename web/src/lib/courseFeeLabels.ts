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
  { key: "application", name: "Application Fee", labelKey: "feeApplication" },
  { key: "registration", name: "Registration Fee", labelKey: "feeRegistration" },
  { key: "resource", name: "Resource Fee", labelKey: "feeResource" },
  { key: "deposit", name: "Deposit", labelKey: "feeDeposit" },
  { key: "library_deposit", name: "Library Deposit", labelKey: "feeLibraryDeposit" },
  { key: "caution", name: "Caution Fee", labelKey: "feeCaution" },
  { key: "admission", name: "Admission Fee", labelKey: "feeAdmission" },
  { key: "security_deposit", name: "Security Deposit", labelKey: "feeSecurityDeposit" },
  { key: "insurance", name: "Insurance", labelKey: "feeInsurance" },
  { key: "orientation", name: "Orientation Fee", labelKey: "feeOrientation" },
  { key: "miscellaneous", name: "Miscellaneous Fee", labelKey: "feeMiscellaneous" },
  { key: "exam", name: "Exam Fee", labelKey: "feeExam" },
  { key: "administrative", name: "Administrative Fee", labelKey: "feeAdministrative" },
  { key: "lab", name: "Lab Fee", labelKey: "feeLab" },
  { key: "lab_studio", name: "Lab/Studio Fee", labelKey: "feeLabStudio" },
  { key: "science_lab", name: "Science Lab Fee", labelKey: "feeScienceLab" },
  { key: "material", name: "Material Fee", labelKey: "feeMaterial" },
  { key: "tuition_deposit", name: "Tuition Deposit", labelKey: "feeTuitionDeposit" },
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
