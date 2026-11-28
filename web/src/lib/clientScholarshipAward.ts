import { loadPathwayMatchInput } from "@/lib/pathwayQuizStorage";
import type { ScholarshipAwardProfile } from "@/lib/scholarshipAward";

/** Browser-side: Pathway360 grades mean we should request eligible (not "up to") awards. */
export function pathwayScholarshipAwardContext(): {
  awardMode: "eligible" | "max";
  profile: ScholarshipAwardProfile | null;
} {
  const prefs = loadPathwayMatchInput();
  const ptptn = prefs?.ptptn;
  if (!ptptn) return { awardMode: "max", profile: null };
  const profile: ScholarshipAwardProfile = {
    levelId: ptptn.levelId,
    gradeIds: ptptn.gradeIds,
    cgpa: ptptn.cgpa,
  };
  const hasGrades = Boolean(
    (profile.gradeIds && profile.gradeIds.length > 0)
    || profile.cgpa != null
    || profile.levelId != null,
  );
  return {
    awardMode: hasGrades ? "eligible" : "max",
    profile: hasGrades ? profile : null,
  };
}

export function appendScholarshipAwardQuery(params: URLSearchParams) {
  const { awardMode, profile } = pathwayScholarshipAwardContext();
  if (awardMode === "eligible") params.set("awardMode", "eligible");
  if (profile?.levelId) params.set("levelId", String(profile.levelId));
  if (profile?.cgpa != null) params.set("cgpa", String(profile.cgpa));
  for (const gradeId of profile?.gradeIds || []) {
    params.append("gradeId", String(gradeId));
  }
}
