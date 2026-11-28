import type { ScholarshipAwardProfile } from "@/lib/scholarshipAward";

export type PathwayCourseFilters = {
  characterId: number;
  studyLevel?: number;
  budget?: number;
  income?: number;
  malaysian?: number;
  uniType?: number;
  studyPlan?: number;
  states?: number[];
  country?: number;
  /** 1-4 = intake quarters, 5 = flexible / any start. */
  joiningDate?: number;
  /** Pathway360 / member grades used for eligible scholarship amounts. */
  awardProfile?: ScholarshipAwardProfile | null;
};

export type PathwayInstitution = "private" | "university" | "polytechnic" | "communityCollege" | "unknown";

export type EligibleCourseCandidate<T> = T & {
  amount: number;
  level: number;
  malaysianFlag: number;
  state: number;
  country: number;
  institution: PathwayInstitution;
  name: string;
  uni_id?: number;
  /** Intake month labels such as Jan, Jun (empty when unknown). */
  intakeMonths?: string[];
};

export type PathwayCourseSelection<T> = {
  rows: T[];
  /** True when nothing fits the budget; rows are the closest Pathway360 fits instead. */
  suggested: boolean;
};

type SoftPreference = {
  studyLevel: boolean;
  budget: boolean;
  uniType: boolean;
  location: boolean;
  intake: boolean;
};

const DEFAULT_SUGGESTION_LIMIT = 8;
const DEFAULT_MATCH_LIMIT = 24;
const DEFAULT_MAX_PER_UNI = 3;

const JOIN_QUARTER_MONTHS: Record<number, string[]> = {
  1: ["Jan", "Feb", "Mar"],
  2: ["Apr", "May", "Jun"],
  3: ["Jul", "Aug", "Sep"],
  4: ["Oct", "Nov", "Dec"],
};

export function budgetMax(budget?: number): number | null {
  if (!budget) return null;
  // 6 = above MYR 100,000, 7 = no budget: both mean no fee cap.
  if (budget === 6 || budget === 7) return null;
  const caps: Record<number, number> = {
    1: 20000,
    2: 40000,
    3: 60000,
    4: 80000,
    5: 100000,
  };
  return caps[budget] ?? null;
}

export function joiningQuarterMonths(joiningDate?: number): string[] | null {
  if (!joiningDate || joiningDate === 5) return null;
  return JOIN_QUARTER_MONTHS[joiningDate] ?? null;
}

function preferredStates(filters: PathwayCourseFilters) {
  return (filters.states ?? []).filter((stateId) => stateId > 0);
}

function locationIsFlexible(filters: PathwayCourseFilters) {
  if (filters.studyPlan === 4) return true;
  if (filters.studyPlan === 1 || filters.studyPlan === 2) {
    return preferredStates(filters).length === 0;
  }
  if (filters.studyPlan === 3) {
    return !(filters.country && filters.country > 0);
  }
  return true;
}

function uniTypeIsFlexible(filters: PathwayCourseFilters) {
  return !filters.uniType || filters.uniType === 3;
}

function intakeIsFlexible(filters: PathwayCourseFilters) {
  return joiningQuarterMonths(filters.joiningDate) == null;
}

function matchesNationality(flag: number, malaysian?: number) {
  if (malaysian === 1) return [1, 2].includes(flag);
  if (malaysian === 2) return [0, 2].includes(flag);
  return true;
}

function matchesStudyLevel(level: number, studyLevel?: number) {
  if (!studyLevel) return true;
  // Preferred pathway "Pre-U" is not a stored course level; keep foundation and diploma routes.
  if (studyLevel === 2) return level === 1 || level === 2 || level === 3;
  return level === studyLevel;
}

function matchesBudget(amount: number, maxFee: number | null) {
  if (maxFee == null) return true;
  // Net fee after discounts may be RM0; negative / missing values are invalid.
  if (!Number.isFinite(amount) || amount < 0) return false;
  return amount <= maxFee;
}

function matchesUniType(institution: PathwayInstitution, uniType?: number) {
  if (uniType === 1) return institution === "private";
  if (uniType === 2) return institution !== "private" && institution !== "unknown";
  return true;
}

function matchesLocation(
  row: Pick<EligibleCourseCandidate<unknown>, "state" | "country">,
  filters: PathwayCourseFilters,
) {
  if (filters.studyPlan === 1 || filters.studyPlan === 2) {
    const states = preferredStates(filters);
    if (states.length > 0) {
      // Incomplete campus state data should not hide an otherwise eligible course.
      if (row.state > 0 && !states.includes(row.state)) return false;
    }
  }
  // country 0 means flexible / any overseas destination.
  if (filters.studyPlan === 3 && filters.country && filters.country > 0) {
    if (row.country > 0 && row.country !== filters.country) return false;
  }
  return true;
}

function matchesIntake(
  row: Pick<EligibleCourseCandidate<unknown>, "intakeMonths">,
  filters: PathwayCourseFilters,
) {
  const wanted = joiningQuarterMonths(filters.joiningDate);
  if (!wanted) return true;
  const months = row.intakeMonths ?? [];
  // Unknown intake should not hard-block a strong pathway fit.
  if (months.length === 0) return true;
  return months.some((month) => wanted.includes(month));
}

function preferenceScore<T>(
  row: EligibleCourseCandidate<T>,
  filters: PathwayCourseFilters,
  maxFee: number | null,
) {
  let score = 0;
  // Prefer priced programmes (including RM0 net after a full scholarship).
  if (Number.isFinite(row.amount) && row.amount > 0) score += 16;
  else if (Number.isFinite(row.amount) && row.amount === 0) score += 10;

  if (filters.studyLevel && matchesStudyLevel(row.level, filters.studyLevel)) score += 12;

  if (maxFee != null && Number.isFinite(row.amount) && row.amount > 0 && row.amount <= maxFee) {
    score += 8;
  } else if (maxFee == null && row.amount > 0) {
    // No fee cap: lightly prefer published nets over unpaid stubs.
    score += 2;
  }

  if (!uniTypeIsFlexible(filters) && matchesUniType(row.institution, filters.uniType)) score += 6;

  if (!locationIsFlexible(filters) && matchesLocation(row, filters)) {
    score += 5;
    const states = preferredStates(filters);
    if (states.length > 0 && row.state > 0 && states.includes(row.state)) score += 2;
  }

  if (!intakeIsFlexible(filters)) {
    const wanted = joiningQuarterMonths(filters.joiningDate) || [];
    const months = row.intakeMonths ?? [];
    if (months.length > 0 && months.some((month) => wanted.includes(month))) score += 4;
  }

  // Soft preference for Malaysian campuses when the plan is Malaysia-first.
  if ((filters.studyPlan === 1 || filters.studyPlan === 2) && row.country === 129) score += 1;

  return score;
}

/** How far a net fee sits above the budget cap (0 when within budget or unknown). */
function budgetDistance(amount: number, maxFee: number | null) {
  if (maxFee == null) return Number.isFinite(amount) && amount >= 0 ? amount : Number.POSITIVE_INFINITY;
  if (!(amount >= 0)) return Number.POSITIVE_INFINITY;
  return Math.max(0, amount - maxFee);
}

function applySoftFilter<T>(
  rows: EligibleCourseCandidate<T>[],
  filters: PathwayCourseFilters,
  soft: SoftPreference,
  maxFee: number | null,
) {
  return rows.filter((row) => {
    if (soft.studyLevel && !matchesStudyLevel(row.level, filters.studyLevel)) return false;
    if (soft.budget && !matchesBudget(row.amount, maxFee)) return false;
    if (soft.uniType && !matchesUniType(row.institution, filters.uniType)) return false;
    if (soft.location && !matchesLocation(row, filters)) return false;
    if (soft.intake && !matchesIntake(row, filters)) return false;
    return true;
  });
}

function buildSoftPasses(filters: PathwayCourseFilters): SoftPreference[] {
  const wantLocation = !locationIsFlexible(filters);
  const wantUniType = !uniTypeIsFlexible(filters);
  const wantIntake = !intakeIsFlexible(filters);
  const wantStudyLevel = Boolean(filters.studyLevel);

  const passes: SoftPreference[] = [
    {
      studyLevel: wantStudyLevel,
      budget: true,
      uniType: wantUniType,
      location: wantLocation,
      intake: wantIntake,
    },
  ];

  if (wantIntake) {
    passes.push({
      studyLevel: wantStudyLevel,
      budget: true,
      uniType: wantUniType,
      location: wantLocation,
      intake: false,
    });
  }
  if (wantLocation) {
    passes.push({
      studyLevel: wantStudyLevel,
      budget: true,
      uniType: wantUniType,
      location: false,
      intake: false,
    });
  }
  if (wantUniType) {
    passes.push({
      studyLevel: wantStudyLevel,
      budget: true,
      uniType: false,
      location: false,
      intake: false,
    });
  }
  if (wantStudyLevel) {
    passes.push({
      studyLevel: false,
      budget: true,
      uniType: false,
      location: false,
      intake: false,
    });
  }

  // Deduplicate identical soft passes.
  const seen = new Set<string>();
  return passes.filter((soft) => {
    const key = JSON.stringify(soft);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function rankRows<T extends { name: string; amount: number }>(
  selected: EligibleCourseCandidate<T>[],
  filters: PathwayCourseFilters,
  maxFee: number | null,
  preferClosestFee: boolean,
) {
  return selected
    .map((row) => ({
      row,
      score: preferenceScore(row, filters, maxFee),
      distance: budgetDistance(row.amount, maxFee),
    }))
    .sort((a, b) =>
      b.score - a.score
      || (preferClosestFee || maxFee == null ? a.distance - b.distance : 0)
      || (b.row.amount > 0 ? 1 : 0) - (a.row.amount > 0 ? 1 : 0)
      || a.row.amount - b.row.amount
      || a.row.name.localeCompare(b.row.name))
    .map(({ row }) => row);
}

function dedupeUnpaidStubs<T extends { name: string; amount: number; uni_id?: number }>(
  ranked: EligibleCourseCandidate<T>[],
) {
  const pricedKeys = new Set(
    ranked
      .filter((row) => row.amount > 0)
      .map((row) => `${row.uni_id ?? ""}::${row.name.trim().toLowerCase()}`),
  );
  return ranked.filter((row) =>
    row.amount > 0
    || !pricedKeys.has(`${row.uni_id ?? ""}::${row.name.trim().toLowerCase()}`),
  );
}

function diversifyByUniversity<T extends { name: string; amount: number; uni_id?: number }>(
  ranked: EligibleCourseCandidate<T>[],
  limit: number,
  maxPerUni: number,
): EligibleCourseCandidate<T>[] {
  if (ranked.length <= limit) return ranked;
  const kept: EligibleCourseCandidate<T>[] = [];
  const perUni = new Map<number, number>();
  const deferred: EligibleCourseCandidate<T>[] = [];

  for (const row of ranked) {
    const uniId = row.uni_id ?? 0;
    const used = perUni.get(uniId) ?? 0;
    if (uniId > 0 && used >= maxPerUni) {
      deferred.push(row);
      continue;
    }
    kept.push(row);
    perUni.set(uniId, used + 1);
    if (kept.length >= limit) return kept;
  }

  for (const row of deferred) {
    kept.push(row);
    if (kept.length >= limit) break;
  }
  return kept;
}

function toPublicRows<T>(ranked: EligibleCourseCandidate<T>[]): T[] {
  return ranked.map((row) => {
    // Strip eligibility-only fields. Keep intakeMonths when the public row type includes it.
    const {
      level: _level,
      malaysianFlag: _malaysianFlag,
      state: _state,
      country: _country,
      institution: _institution,
      ...publicRow
    } = row;
    return publicRow as T;
  });
}

export function selectEligiblePathwayCourses<T extends { name: string; amount: number }>(
  rows: EligibleCourseCandidate<T>[],
  filters: PathwayCourseFilters,
  options?: { suggestionLimit?: number; matchLimit?: number; maxPerUniversity?: number },
): PathwayCourseSelection<T> {
  const maxFee = budgetMax(filters.budget);
  const suggestionLimit = options?.suggestionLimit ?? DEFAULT_SUGGESTION_LIMIT;
  const matchLimit = options?.matchLimit ?? DEFAULT_MATCH_LIMIT;
  const maxPerUniversity = options?.maxPerUniversity ?? DEFAULT_MAX_PER_UNI;
  const hard = rows.filter((row) => matchesNationality(row.malaysianFlag, filters.malaysian));

  const softPasses = buildSoftPasses(filters);

  let matched: EligibleCourseCandidate<T>[] = [];
  for (const soft of softPasses) {
    const next = applySoftFilter(hard, filters, soft, maxFee);
    if (next.length === 0) continue;
    // Skip a budget hit that only kept unpaid stubs when priced courses exist.
    if (
      soft.budget
      && maxFee != null
      && next.every((row) => !(row.amount > 0))
      && hard.some((row) => row.amount > 0)
    ) {
      continue;
    }
    matched = next;
    break;
  }

  if (matched.length > 0 || maxFee == null) {
    const selected = matched.length > 0
      ? matched
      : applySoftFilter(hard, filters, {
          studyLevel: false,
          budget: false,
          uniType: false,
          location: false,
          intake: false,
        }, maxFee);
    const ranked = diversifyByUniversity(
      dedupeUnpaidStubs(rankRows(selected, filters, maxFee, maxFee == null)),
      matchLimit,
      maxPerUniversity,
    );
    return { rows: toPublicRows(ranked), suggested: false };
  }

  // Nothing within budget: suggest closest Pathway360 fits by preference, then fee distance.
  // Keep study-level preference in the first suggestion pool when possible.
  let suggestionPool = applySoftFilter(hard, filters, {
    studyLevel: Boolean(filters.studyLevel),
    budget: false,
    uniType: false,
    location: false,
    intake: false,
  }, maxFee);
  if (suggestionPool.length === 0) {
    suggestionPool = applySoftFilter(hard, filters, {
      studyLevel: false,
      budget: false,
      uniType: false,
      location: false,
      intake: false,
    }, maxFee);
  }
  // Over-budget suggestions should surface priced programmes, not unpaid stubs.
  if (suggestionPool.some((row) => row.amount > 0)) {
    suggestionPool = suggestionPool.filter((row) => row.amount > 0);
  }
  const ranked = diversifyByUniversity(
    dedupeUnpaidStubs(rankRows(suggestionPool, filters, maxFee, true)),
    suggestionLimit,
    maxPerUniversity,
  );
  return { rows: toPublicRows(ranked), suggested: ranked.length > 0 };
}
