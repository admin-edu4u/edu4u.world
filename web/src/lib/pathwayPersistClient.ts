import {
  loadPathwayCompletedForm,
  loadPathwayMatchInput,
  loadPathwayMatchResults,
  type PathwayQuizFormState,
} from "@/lib/pathwayQuizStorage";

const PENDING_AUTH_KEY = "edu4u.pathway360.pendingAuth";

export type PathwayPendingAuth = {
  save: boolean;
  redirect?: string;
  preferredCourseId?: number;
};

const EMPTY_FORM: PathwayQuizFormState = {
  phone: "",
  dobDay: "",
  dobMonth: "",
  dobYear: "",
  describe: [],
  interest: [],
  levelName: "",
  schoolName: "",
  subjects: [],
  sportName: "",
  talentName: "",
  societyName: "",
  states: [],
  uniRegName: "",
};

export function setPathwayPendingAuth(pending: PathwayPendingAuth) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(PENDING_AUTH_KEY, JSON.stringify(pending));
  } catch {
    // ignore
  }
}

export function loadPathwayPendingAuth(): PathwayPendingAuth | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(PENDING_AUTH_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as PathwayPendingAuth;
    if (!data || typeof data !== "object" || !data.save) return null;
    return {
      save: true,
      redirect: typeof data.redirect === "string" ? data.redirect : undefined,
      preferredCourseId:
        typeof data.preferredCourseId === "number" ? data.preferredCourseId : undefined,
    };
  } catch {
    return null;
  }
}

export function clearPathwayPendingAuth() {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(PENDING_AUTH_KEY);
  } catch {
    // ignore
  }
}

export function buildPathwaySaveBody(options?: { preferredCourseId?: number }) {
  const input = loadPathwayMatchInput();
  const cards = loadPathwayMatchResults() ?? [];
  const form = loadPathwayCompletedForm(EMPTY_FORM);
  const cgpaRaw = form?.cgpa?.trim() ? Number(form.cgpa) : input?.ptptn?.cgpa;
  const cgpa = typeof cgpaRaw === "number" && Number.isFinite(cgpaRaw) ? cgpaRaw : undefined;

  return {
    describe: form?.describe?.length ? form.describe : input?.describe ?? [],
    interest: form?.interest?.length ? form.interest : input?.interest ?? [],
    characters: cards.map((card) => ({ id: card.id, percentage: card.percentage })),
    gender: form?.gender ?? input?.gender,
    phone: form?.phone,
    dobDay: form?.dobDay,
    dobMonth: form?.dobMonth,
    dobYear: form?.dobYear,
    malaysian: form?.malaysian ?? input?.malaysian,
    academic: form?.academic,
    levelId: form?.levelId ?? input?.ptptn?.levelId,
    schoolName: form?.schoolName,
    stream: form?.stream ?? input?.stream,
    resultType: form?.resultType ?? input?.ptptn?.resultType,
    subjects: (form?.subjects ?? []).map((subject) => ({
      id: subject.id,
      gradeId: subject.gradeId,
    })),
    cgpa,
    income: form?.income ?? input?.income,
    budget: form?.budget ?? input?.budget,
    bumi: form?.bumi ?? input?.bumi,
    studyLevel: form?.studyLevel ?? input?.studyLevel,
    joiningDate: form?.joiningDate ?? input?.joiningDate,
    studyPlan: form?.studyPlan ?? input?.studyPlan,
    states: form?.states?.length ? form.states : input?.states ?? [],
    country: form?.country ?? input?.country,
    uniType: form?.uniType ?? input?.uniType,
    regUni: form?.regUni,
    uniRegName: form?.uniRegName,
    preferredCourseId: options?.preferredCourseId,
  };
}

export async function persistPathwayProfile(options?: { preferredCourseId?: number }) {
  const body = buildPathwaySaveBody(options);
  if (!body.describe.length && !body.interest.length && !body.characters.length) {
    return { status: false as const, msg: "No Pathway360 data to save" };
  }
  const res = await fetch("/api/pathway360/save", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as { status?: boolean; msg?: string };
  if (!res.ok || !data.status) {
    return { status: false as const, msg: data.msg || "errSystem" };
  }
  return { status: true as const };
}
