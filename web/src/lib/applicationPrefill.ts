import { formatMalaysianPhoneInternational } from "@/lib/phone";
import {
  loadPathwayQuizProgress,
  type PathwayQuizFormState,
} from "@/lib/pathwayQuizStorage";

export type ApplicationPrefill = {
  salutation?: string;
  name?: string;
  dob_date?: string;
  dob_month?: string;
  dob_year?: string;
  gender?: string;
  nationality?: string;
  contact_no?: string;
  email?: string;
  qualification?: string;
  school_name?: string;
  income?: string;
  programme_month?: string;
  programme_year?: string;
};

const EMPTY_PATHWAY_FORM: PathwayQuizFormState = {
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

function pad2(value: string | number | undefined | null): string {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return raw;
  return String(Math.trunc(n)).padStart(2, "0");
}

function clean(value: string | undefined | null): string {
  return String(value ?? "").trim();
}

/** Pathway joiningDate quarters -> first month of that intake window. */
function joiningMonth(joiningDate?: number): string {
  if (joiningDate === 1) return "1";
  if (joiningDate === 2) return "4";
  if (joiningDate === 3) return "7";
  if (joiningDate === 4) return "10";
  return "";
}

function intakeYearForMonth(month: string): string {
  const monthNum = Number(month);
  if (!Number.isFinite(monthNum) || monthNum < 1) return "";
  const now = new Date();
  const year = now.getFullYear();
  return String(monthNum < now.getMonth() + 1 ? year + 1 : year);
}

export function pathwayApplicationPrefill(): ApplicationPrefill {
  const saved = loadPathwayQuizProgress(EMPTY_PATHWAY_FORM);
  if (!saved) return {};
  const form = saved.form;
  const gender = form.gender === 1 || form.gender === 2 ? String(form.gender) : "";
  const nationality = form.malaysian === 1 || form.malaysian === 2 ? String(form.malaysian) : "";
  const phone = clean(form.phone);
  const programmeMonth = joiningMonth(form.joiningDate);
  const income = form.income === 1 || form.income === 2 || form.income === 3 ? String(form.income) : "";
  const qualification = form.levelId && form.levelId > 0 ? String(form.levelId) : "";

  return {
    salutation: gender === "1" ? "Mr" : gender === "2" ? "Ms" : "",
    gender,
    nationality,
    contact_no: phone ? formatMalaysianPhoneInternational(phone) || phone : "",
    dob_date: pad2(form.dobDay),
    dob_month: pad2(form.dobMonth),
    dob_year: clean(form.dobYear),
    school_name: clean(form.schoolName),
    qualification,
    income,
    programme_month: programmeMonth,
    programme_year: intakeYearForMonth(programmeMonth),
  };
}

export function mergeApplicationPrefill(
  ...sources: Array<ApplicationPrefill | null | undefined>
): ApplicationPrefill {
  const out: ApplicationPrefill = {};
  for (const source of sources) {
    if (!source) continue;
    for (const [key, value] of Object.entries(source) as Array<[keyof ApplicationPrefill, string | undefined]>) {
      const next = clean(value);
      if (next) out[key] = next;
    }
  }
  return out;
}

export function hasApplicationPrefill(prefill: ApplicationPrefill): boolean {
  return Object.values(prefill).some((value) => clean(value));
}
