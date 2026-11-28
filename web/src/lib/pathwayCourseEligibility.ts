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
};

type SoftPreference = {
  studyLevel: boolean;
  budget: boolean;
  uniType: boolean;
  location: boolean;
};

export function budgetMax(budget?: number): number | null {
  if (!budget) return null;
  const caps: Record<number, number> = {
    1: 20000,
    2: 40000,
    3: 60000,
    4: 80000,
    5: 100000,
  };
  return caps[budget] ?? null;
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
  // Unknown fees stay visible; known fees must fit the selected budget.
  if (amount <= 0) return true;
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
    const states = filters.states ?? [];
    if (states.length > 0) {
      // Incomplete campus state data should not hide an otherwise eligible course.
      if (row.state > 0 && !states.includes(row.state)) return false;
    }
  }
  if (filters.studyPlan === 3 && filters.country) {
    if (row.country > 0 && row.country !== filters.country) return false;
  }
  return true;
}

function preferenceScore<T>(
  row: EligibleCourseCandidate<T>,
  filters: PathwayCourseFilters,
  maxFee: number | null,
) {
  let score = 0;
  if (filters.studyLevel && matchesStudyLevel(row.level, filters.studyLevel)) score += 8;
  if (maxFee != null && row.amount > 0 && row.amount <= maxFee) score += 4;
  if (filters.uniType && matchesUniType(row.institution, filters.uniType)) score += 2;
  if (matchesLocation(row, filters)) score += 1;
  return score;
}

export function selectEligiblePathwayCourses<T extends { name: string; amount: number }>(
  rows: EligibleCourseCandidate<T>[],
  filters: PathwayCourseFilters,
): T[] {
  const maxFee = budgetMax(filters.budget);
  const hard = rows.filter((row) => matchesNationality(row.malaysianFlag, filters.malaysian));

  const softPasses: SoftPreference[] = [
    { studyLevel: true, budget: true, uniType: true, location: true },
    { studyLevel: true, budget: true, uniType: true, location: false },
    { studyLevel: true, budget: true, uniType: false, location: false },
    { studyLevel: true, budget: false, uniType: false, location: false },
    { studyLevel: false, budget: false, uniType: false, location: false },
  ];

  let selected = hard;
  for (const soft of softPasses) {
    const next = hard.filter((row) => {
      if (soft.studyLevel && !matchesStudyLevel(row.level, filters.studyLevel)) return false;
      if (soft.budget && !matchesBudget(row.amount, maxFee)) return false;
      if (soft.uniType && !matchesUniType(row.institution, filters.uniType)) return false;
      if (soft.location && !matchesLocation(row, filters)) return false;
      return true;
    });
    if (next.length > 0) {
      selected = next;
      break;
    }
  }

  return selected
    .map((row) => ({ row, score: preferenceScore(row, filters, maxFee) }))
    .sort((a, b) => b.score - a.score || a.row.amount - b.row.amount || a.row.name.localeCompare(b.row.name))
    .map(({ row }) => {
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
