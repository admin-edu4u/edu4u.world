/** Keep in sync with SCHOLARSHIP_AWARD_MAX_DESC in admin/constants. */
const SCHOLARSHIP_AWARD_MAX_DESC = "workbook-award-max";

export type ScholarshipAwardMode = "max" | "eligible";

export type ScholarshipAwardProfile = {
  levelId?: number;
  gradeIds?: number[];
  cgpa?: number;
};

export type ScholarshipDiscountTier = {
  sd_s_id?: number | null;
  sd_level_id?: number | null;
  sd_count?: number | null;
  sd_grade?: string | number | null;
  sd_is_above?: number | null;
  sd_amt?: number | null;
  sd_percentage?: number | null;
  sd_is_amt?: number | null;
  sd_is_manual?: number | null;
  sd_desc?: string | null;
};

function isAwardMaxCap(discount: ScholarshipDiscountTier) {
  return String(discount.sd_desc || "").trim() === SCHOLARSHIP_AWARD_MAX_DESC;
}

function tierValue(
  tuition: number,
  discount: ScholarshipDiscountTier,
) {
  if (Number(discount.sd_is_manual)) return 0;
  const value = Number(discount.sd_is_amt)
    ? Number(discount.sd_amt)
    : tuition > 0
      ? tuition * Math.min(100, Number(discount.sd_percentage) || 0) / 100
      : 0;
  if (!Number.isFinite(value) || value <= 0) return 0;
  return tuition > 0 ? Math.min(tuition, Math.round(value * 100) / 100) : Math.round(value * 100) / 100;
}

/** Published maximum award across workbook-award-max rows (ceiling only). */
export function scholarshipAwardCap(tuition: number, discounts: ScholarshipDiscountTier[]) {
  let cap = 0;
  for (const discount of discounts) {
    if (!isAwardMaxCap(discount)) continue;
    cap = Math.max(cap, tierValue(tuition, discount));
  }
  return cap;
}

function qualifiesForTier(
  discount: ScholarshipDiscountTier,
  profile: ScholarshipAwardProfile | null | undefined,
) {
  if (Number(discount.sd_is_manual)) return true;
  if (isAwardMaxCap(discount)) return false;

  const levelId = Number(discount.sd_level_id) || 0;
  if (levelId > 0) {
    if (profile?.levelId == null || levelId !== profile.levelId) return false;
  }

  const needCount = Number(discount.sd_count) || 0;
  const gradeThreshold = Number(discount.sd_grade) || 0;
  // Open / general tier for the matched level (or any level when level is 0).
  if (needCount <= 0 && gradeThreshold <= 0) return true;

  const gradeIds = profile?.gradeIds ?? [];
  if (!gradeIds.length) return false;

  let count = 0;
  for (const gradeId of gradeIds) {
    if (Number(discount.sd_is_above) === 1) {
      if (gradeId <= gradeThreshold) count += 1;
    } else if (gradeId === gradeThreshold) {
      count += 1;
    }
  }
  return count >= needCount;
}

function hasGradeBasedTiers(discounts: ScholarshipDiscountTier[]) {
  return discounts.some((discount) => !isAwardMaxCap(discount) && !Number(discount.sd_is_manual));
}

/**
 * Resolve a scholarship discount for display / budget math.
 * - max: highest listed award (including workbook caps). Use before login / Pathway360.
 * - eligible: grade-matched tiers only, capped by workbook max. Use after login or Pathway360.
 *   When a scholarship only has workbook max rows (no grade tiers yet), fall back to that
 *   published max so fee cards still show a discount instead of going blank.
 */
export function resolveScholarshipAward(
  tuition: number,
  discounts: ScholarshipDiscountTier[],
  options?: {
    mode?: ScholarshipAwardMode;
    profile?: ScholarshipAwardProfile | null;
    /** Catalogue "after offers" net; only used for anonymous max estimates. */
    conditionalNet?: number | null;
    grossTotal?: number;
  },
) {
  const mode = options?.mode ?? "max";
  const grossTotal = options?.grossTotal ?? tuition;
  let award = 0;
  let fromGradeTier = false;

  if (mode === "max") {
    const conditionalNet = options?.conditionalNet;
    if (conditionalNet != null && tuition > conditionalNet) {
      award = Math.max(award, tuition - conditionalNet);
    }
    for (const discount of discounts) {
      award = Math.max(award, tierValue(tuition, discount));
    }
  } else {
    // Prefer the most specific qualifying band (highest subject count), then the
    // stronger award. This keeps staircase tables like 8As→100%, 5As→30% correct.
    let bestCount = -1;
    for (const discount of discounts) {
      if (!qualifiesForTier(discount, options?.profile)) continue;
      const value = tierValue(tuition, discount);
      if (value <= 0) continue;
      const count = Number(discount.sd_count) || 0;
      if (count > bestCount || (count === bestCount && value > award)) {
        bestCount = count;
        award = value;
        fromGradeTier = true;
      }
    }
    const cap = scholarshipAwardCap(tuition, discounts);
    if (cap > 0 && award > 0) award = Math.min(award, cap);
    // Import caps only: nothing grade-based to personalise against.
    if (award <= 0 && cap > 0 && !hasGradeBasedTiers(discounts)) {
      award = cap;
      fromGradeTier = false;
    }
  }

  const scholarshipDiscount = Math.min(Math.max(0, award), Math.max(0, grossTotal));
  const netTotal = Math.max(0, Math.max(0, grossTotal) - scholarshipDiscount);
  return {
    mode,
    scholarshipDiscount,
    netTotal,
    /** True when the amount is a personalised grade match, not a published maximum. */
    eligible: mode === "eligible" && fromGradeTier && scholarshipDiscount > 0,
  };
}

/** Map a CGPA onto the best matching subject_grades band id for that qualification. */
export function gradeIdFromCgpa(
  cgpa: number,
  bands: { sg_id: number; sg_grade: string | null }[],
): number | null {
  if (!Number.isFinite(cgpa)) return null;
  let best: { sg_id: number; threshold: number } | null = null;
  for (const band of bands) {
    const label = String(band.sg_grade || "").trim().toLowerCase();
    if (!label) continue;
    const exact = Number.parseFloat(label);
    if (Number.isFinite(exact) && !label.includes("above") && Math.abs(exact - cgpa) < 0.001) {
      return band.sg_id;
    }
    const match = label.match(/(\d+(?:\.\d+)?)\s*&?\s*above/);
    if (!match) continue;
    const threshold = Number(match[1]);
    if (!Number.isFinite(threshold) || cgpa < threshold) continue;
    if (!best || threshold > best.threshold || (threshold === best.threshold && band.sg_id < best.sg_id)) {
      best = { sg_id: band.sg_id, threshold };
    }
  }
  return best?.sg_id ?? null;
}

export function hasScholarshipProfile(
  profile: ScholarshipAwardProfile | null | undefined,
): profile is ScholarshipAwardProfile {
  if (!profile) return false;
  return Boolean(
    (profile.gradeIds && profile.gradeIds.length > 0)
    || (profile.cgpa != null && Number.isFinite(profile.cgpa))
    || profile.levelId != null,
  );
}
