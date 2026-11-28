import type { PathwaySubjectSelection } from "@/components/PathwaySubjectPicker";
import type { PtptnQuizProfile } from "@/lib/pathwayPtptn";

export type PathwayQuizFormState = {
  gender?: number;
  phone: string;
  dobDay: string;
  dobMonth: string;
  dobYear: string;
  malaysian?: number;
  describe: number[];
  interest: number[];
  academic?: number;
  levelId?: number;
  levelName: string;
  schoolName: string;
  stream?: number;
  resultType?: number;
  subjects: PathwaySubjectSelection[];
  cgpa?: string;
  represent?: number;
  representLevel?: number;
  sportName: string;
  talent?: number;
  talentLevel?: number;
  talentName: string;
  club?: number;
  role?: number;
  clubLevel?: number;
  societyName: string;
  income?: number;
  budget?: number;
  bumi?: number;
  studyLevel?: number;
  joiningDate?: number;
  studyPlan?: number;
  states: number[];
  country?: number;
  uniType?: number;
  regUni?: number;
  uniRegName: string;
};

type PersistedPayload = {
  v: 1 | 2 | 3;
  tab: number;
  form: PathwayQuizFormState;
  savedAt: number;
};

const MAX_QUIZ_TAB = 10;

function migrateSavedTab(version: number, tab: number) {
  let next = Math.max(0, Math.floor(tab));
  // v1 ended at tab 9 (loading). v2 inserted PTPTN eligibility after grades.
  if (version === 1 && next >= 4) next += 1;
  // v3 moves PTPTN eligibility to after university preferences.
  if (version < 3) {
    if (next === 4) next = 9;
    else if (next >= 5 && next <= 9) next -= 1;
  }
  return Math.min(MAX_QUIZ_TAB, next);
}

const STORAGE_KEY = "edu4u.pathway360.progress";

function isNumberArray(value: unknown): value is number[] {
  return Array.isArray(value) && value.every((x) => typeof x === "number");
}

function parseSubjects(value: unknown): PathwaySubjectSelection[] {
  if (!Array.isArray(value)) return [];
  const out: PathwaySubjectSelection[] = [];
  for (const item of value) {
    if (
      item &&
      typeof item === "object" &&
      typeof (item as PathwaySubjectSelection).id === "number" &&
      typeof (item as PathwaySubjectSelection).name === "string"
    ) {
      const gradeId = (item as PathwaySubjectSelection).gradeId;
      out.push({
        id: (item as PathwaySubjectSelection).id,
        name: (item as PathwaySubjectSelection).name,
        gradeId: typeof gradeId === "number" ? gradeId : null,
        grade: typeof item.grade === "string" ? item.grade : undefined,
      });
    }
  }
  return out;
}

function parseForm(raw: unknown, fallback: PathwayQuizFormState): PathwayQuizFormState | null {
  if (!raw || typeof raw !== "object") return null;
  const f = raw as Record<string, unknown>;

  return {
    ...fallback,
    gender: typeof f.gender === "number" ? f.gender : undefined,
    phone: typeof f.phone === "string" ? f.phone : fallback.phone,
    dobDay: typeof f.dobDay === "string" ? f.dobDay : fallback.dobDay,
    dobMonth: typeof f.dobMonth === "string" ? f.dobMonth : fallback.dobMonth,
    dobYear: typeof f.dobYear === "string" ? f.dobYear : fallback.dobYear,
    malaysian: typeof f.malaysian === "number" ? f.malaysian : undefined,
    describe: isNumberArray(f.describe) ? f.describe : fallback.describe,
    interest: isNumberArray(f.interest) ? f.interest : fallback.interest,
    academic: typeof f.academic === "number" ? f.academic : undefined,
    levelId: typeof f.levelId === "number" ? f.levelId : undefined,
    levelName: typeof f.levelName === "string" ? f.levelName : fallback.levelName,
    schoolName: typeof f.schoolName === "string" ? f.schoolName : fallback.schoolName,
    stream: typeof f.stream === "number" ? f.stream : undefined,
    resultType: typeof f.resultType === "number" ? f.resultType : undefined,
    subjects: parseSubjects(f.subjects),
    cgpa: typeof f.cgpa === "string" ? f.cgpa : undefined,
    represent: typeof f.represent === "number" ? f.represent : undefined,
    representLevel: typeof f.representLevel === "number" ? f.representLevel : undefined,
    sportName: typeof f.sportName === "string" ? f.sportName : fallback.sportName,
    talent: typeof f.talent === "number" ? f.talent : undefined,
    talentLevel: typeof f.talentLevel === "number" ? f.talentLevel : undefined,
    talentName: typeof f.talentName === "string" ? f.talentName : fallback.talentName,
    club: typeof f.club === "number" ? f.club : undefined,
    role: typeof f.role === "number" ? f.role : undefined,
    clubLevel: typeof f.clubLevel === "number" ? f.clubLevel : undefined,
    societyName: typeof f.societyName === "string" ? f.societyName : fallback.societyName,
    income: typeof f.income === "number" ? f.income : undefined,
    budget: typeof f.budget === "number" ? f.budget : undefined,
    bumi: typeof f.bumi === "number" ? f.bumi : undefined,
    studyLevel: typeof f.studyLevel === "number" ? f.studyLevel : undefined,
    joiningDate: typeof f.joiningDate === "number" ? f.joiningDate : undefined,
    studyPlan: typeof f.studyPlan === "number" ? f.studyPlan : fallback.studyPlan,
    states: isNumberArray(f.states) ? f.states : fallback.states,
    country: typeof f.country === "number" ? f.country : undefined,
    uniType: typeof f.uniType === "number" ? f.uniType : undefined,
    regUni: typeof f.regUni === "number" ? f.regUni : undefined,
    uniRegName: typeof f.uniRegName === "string" ? f.uniRegName : fallback.uniRegName,
  };
}

export function loadPathwayQuizProgress(
  fallbackForm: PathwayQuizFormState,
): { tab: number; form: PathwayQuizFormState } | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as PersistedPayload;
    if ((data.v !== 1 && data.v !== 2 && data.v !== 3) || typeof data.tab !== "number") return null;
    const tab = migrateSavedTab(data.v, data.tab);
    const form = parseForm(data.form, fallbackForm);
    if (!form) return null;
    return { tab, form };
  } catch {
    return null;
  }
}

export function savePathwayQuizProgress(tab: number, form: PathwayQuizFormState): void {
  if (typeof window === "undefined") return;
  try {
    const payload: PersistedPayload = {
      v: 3,
      tab: Math.min(MAX_QUIZ_TAB, Math.max(0, tab)),
      form,
      savedAt: Date.now(),
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Quota or private mode; ignore.
  }
}

export function clearPathwayQuizProgress(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

export type PathwayMatchInput = {
  describe: number[];
  interest: number[];
  gender?: number;
  malaysian?: number;
  stream?: number;
  studyLevel?: number;
  budget?: number;
  income?: number;
  bumi?: number;
  joiningDate?: number;
  studyPlan?: number;
  states?: number[];
  country?: number;
  uniType?: number;
  ptptn?: PtptnQuizProfile;
  ptptnMemberId?: number;
};

export type PathwayMatchResultCard = {
  id: number;
  name: string;
  major: string;
  avg_salary: number;
  desc: string;
  avatar: string;
  percentage: number;
  rank: number;
  courseCount: number;
  universityCount: number;
};

const MATCH_INPUT_KEY = "edu4u.pathway360.matchInput";
const MATCH_RESULTS_KEY = "edu4u.pathway360.matchResults";
const COMPLETED_FORM_KEY = "edu4u.pathway360.completedForm";

export function savePathwayMatchInput(input: PathwayMatchInput): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(MATCH_RESULTS_KEY);
    window.localStorage.setItem(MATCH_INPUT_KEY, JSON.stringify({ v: 1, ...input, savedAt: Date.now() }));
  } catch {
    // ignore
  }
}

export function loadPathwayMatchInput(): PathwayMatchInput | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(MATCH_INPUT_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as PathwayMatchInput & { v?: number };
    if (!isNumberArray(data.describe) || !isNumberArray(data.interest)) return null;
    return {
      describe: data.describe,
      interest: data.interest,
      gender: typeof data.gender === "number" ? data.gender : undefined,
      malaysian: typeof data.malaysian === "number" ? data.malaysian : undefined,
      stream: typeof data.stream === "number" ? data.stream : undefined,
      studyLevel: typeof data.studyLevel === "number" ? data.studyLevel : undefined,
      budget: typeof data.budget === "number" ? data.budget : undefined,
      income: typeof data.income === "number" ? data.income : undefined,
      bumi: typeof data.bumi === "number" ? data.bumi : undefined,
      joiningDate: typeof data.joiningDate === "number" ? data.joiningDate : undefined,
      studyPlan: typeof data.studyPlan === "number" ? data.studyPlan : undefined,
      states: isNumberArray(data.states) ? data.states : undefined,
      country: typeof data.country === "number" ? data.country : undefined,
      uniType: typeof data.uniType === "number" ? data.uniType : undefined,
      ptptn: parsePtptnQuizProfile(data.ptptn),
      ptptnMemberId: typeof data.ptptnMemberId === "number" ? data.ptptnMemberId : undefined,
    };
  } catch {
    return null;
  }
}

export function linkPathwayGradesToMember(memberId: number): PathwayMatchInput | null {
  const input = loadPathwayMatchInput();
  if (!input?.ptptn || (input.ptptnMemberId != null && input.ptptnMemberId !== memberId)) return null;
  const next = { ...input, ptptnMemberId: memberId };
  try {
    window.localStorage.setItem(MATCH_INPUT_KEY, JSON.stringify({ v: 1, ...next, savedAt: Date.now() }));
  } catch {
    // The current page can still use the results without local storage.
  }
  return next;
}

function parsePtptnQuizProfile(value: unknown): PtptnQuizProfile | undefined {
  if (!value || typeof value !== "object") return undefined;
  const profile = value as PtptnQuizProfile;
  return {
    age: Number.isInteger(profile.age) && profile.age! >= 0 ? profile.age : undefined,
    levelId: Number.isInteger(profile.levelId) ? profile.levelId : undefined,
    resultType: Number.isInteger(profile.resultType) ? profile.resultType : undefined,
    grades: Array.isArray(profile.grades) ? profile.grades.filter((grade) => typeof grade === "string") : undefined,
    gradeIds: Array.isArray(profile.gradeIds)
      ? profile.gradeIds.filter((id): id is number => typeof id === "number" && id > 0)
      : undefined,
    cgpa: typeof profile.cgpa === "number" && profile.cgpa >= 0 && profile.cgpa <= 4 ? profile.cgpa : undefined,
  };
}

export function savePathwayMatchResults(cards: PathwayMatchResultCard[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MATCH_RESULTS_KEY, JSON.stringify({ v: 1, cards, savedAt: Date.now() }));
  } catch {
    // ignore
  }
}

export function loadPathwayMatchResults(): PathwayMatchResultCard[] | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(MATCH_RESULTS_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as { v?: number; cards?: PathwayMatchResultCard[] };
    if (data.v !== 1 || !Array.isArray(data.cards)) return null;
    return data.cards;
  } catch {
    return null;
  }
}

export function savePathwayCompletedForm(form: PathwayQuizFormState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      COMPLETED_FORM_KEY,
      JSON.stringify({ v: 1, form, savedAt: Date.now() }),
    );
  } catch {
    // ignore
  }
}

export function loadPathwayCompletedForm(
  fallbackForm: PathwayQuizFormState,
): PathwayQuizFormState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(COMPLETED_FORM_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as { v?: number; form?: unknown };
    if (data.v !== 1) return null;
    return parseForm(data.form, fallbackForm);
  } catch {
    return null;
  }
}

export function clearPathwayMatchSession(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(MATCH_INPUT_KEY);
    window.localStorage.removeItem(MATCH_RESULTS_KEY);
  } catch {
    // ignore
  }
}
