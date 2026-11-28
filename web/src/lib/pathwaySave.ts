import type { SupabaseClient } from "@supabase/supabase-js";
import { nextSerialId } from "@/lib/nextSerialId";
import { normalizeContactNo } from "@/lib/member/profile";

export type PathwaySaveCharacter = {
  id: number;
  percentage: number;
};

export type PathwaySaveSubject = {
  id: number;
  gradeId?: number | null;
};

export type PathwaySavePayload = {
  describe: number[];
  interest: number[];
  characters: PathwaySaveCharacter[];
  gender?: number;
  phone?: string;
  dobDay?: string | number;
  dobMonth?: string | number;
  dobYear?: string | number;
  malaysian?: number;
  academic?: number;
  levelId?: number;
  schoolName?: string;
  stream?: number;
  resultType?: number;
  subjects?: PathwaySaveSubject[];
  cgpa?: number;
  income?: number;
  budget?: number;
  bumi?: number;
  studyLevel?: number;
  joiningDate?: number;
  studyPlan?: number;
  states?: number[];
  country?: number;
  uniType?: number;
  regUni?: number;
  uniRegName?: string;
  preferredCourseId?: number;
};

function csvIds(ids: number[] | undefined) {
  return (ids ?? []).filter((id) => Number.isFinite(id) && id > 0).join(",");
}

function intOrNull(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

function strOrEmpty(value: unknown) {
  return String(value ?? "").trim();
}

/** Persist a completed Pathway360 quiz onto an app_users account. */
export async function savePathwayToUser(
  supabase: SupabaseClient,
  userId: number,
  payload: PathwaySavePayload,
) {
  const now = new Date().toISOString();
  const describe = (payload.describe ?? []).filter((id) => Number.isFinite(id) && id > 0);
  const interest = (payload.interest ?? []).filter((id) => Number.isFinite(id) && id > 0);
  const characters = (payload.characters ?? [])
    .filter((card) => Number.isFinite(card.id) && card.id > 0)
    .map((card) => ({
      id: Math.trunc(card.id),
      percentage: Number.isFinite(card.percentage) ? card.percentage : 0,
    }));

  if (!describe.length && !interest.length && !characters.length) {
    return { status: false as const, msg: "No Pathway360 data to save" };
  }

  const userUpdates: Record<string, unknown> = {
    updated_at: now,
  };
  if (describe.length) userUpdates.personality = csvIds(describe);
  if (interest.length) userUpdates.interests = csvIds(interest);
  if (characters.length) userUpdates.character = JSON.stringify(characters);

  const gender = intOrNull(payload.gender);
  if (gender === 1 || gender === 2) userUpdates.gender = gender;

  const malaysian = intOrNull(payload.malaysian);
  if (malaysian === 1 || malaysian === 2) userUpdates.is_malaysian = malaysian;

  const stream = intOrNull(payload.stream);
  if (stream != null && stream >= 0) userUpdates.stream = stream;

  const dobDay = intOrNull(payload.dobDay);
  const dobMonth = intOrNull(payload.dobMonth);
  const dobYear = intOrNull(payload.dobYear);
  if (dobDay && dobDay > 0) userUpdates.dob_day = dobDay;
  if (dobMonth && dobMonth > 0) userUpdates.dob_month = dobMonth;
  if (dobYear && dobYear > 1900) userUpdates.dob_year = dobYear;

  const phone = strOrEmpty(payload.phone);
  if (phone) {
    userUpdates.contact_code = "60";
    userUpdates.contact_no = normalizeContactNo(phone);
  }

  const preferredCourseId = intOrNull(payload.preferredCourseId);
  if (preferredCourseId && preferredCourseId > 0) {
    userUpdates.preferred_course = preferredCourseId;
  }

  const { error: userError } = await supabase
    .from("app_users")
    .update(userUpdates)
    .eq("id", userId);
  if (userError) {
    console.error("[pathway save] app_users", userError);
    return { status: false as const, msg: "errSystem" };
  }

  const levelId = intOrNull(payload.levelId);
  const academicLevel = intOrNull(payload.academic);
  const schoolName = strOrEmpty(payload.schoolName);
  if (levelId || academicLevel || schoolName || malaysian) {
    const academicRow = {
      is_malaysian: malaysian === 1 || malaysian === 2 ? malaysian : null,
      a_level: academicLevel && academicLevel > 0 ? academicLevel : null,
      a_qualification: levelId && levelId > 0 ? levelId : null,
      a_school: schoolName || null,
      updated_at: now,
    };
    const { data: existingAcademic } = await supabase
      .from("academics")
      .select("a_id")
      .eq("a_user_id", userId)
      .order("a_id", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (existingAcademic?.a_id) {
      await supabase.from("academics").update(academicRow).eq("a_id", existingAcademic.a_id);
    } else {
      const aId = await nextSerialId(supabase, "academics", "a_id");
      await supabase.from("academics").insert({
        a_id: aId,
        a_user_id: userId,
        ...academicRow,
        created_at: now,
      });
    }
  }

  const income = intOrNull(payload.income);
  const budget = intOrNull(payload.budget);
  const bumi = intOrNull(payload.bumi);
  if (income || budget || bumi) {
    const familyRow = {
      f_income: income && income > 0 ? income : null,
      f_budget: budget && budget > 0 ? budget : null,
      f_is_bumiputera: bumi === 1 || bumi === 2 ? bumi : null,
      updated_at: now,
    };
    const { data: existingFamily } = await supabase
      .from("families")
      .select("f_id")
      .eq("f_user_id", userId)
      .order("f_id", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (existingFamily?.f_id) {
      await supabase.from("families").update(familyRow).eq("f_id", existingFamily.f_id);
    } else {
      const fId = await nextSerialId(supabase, "families", "f_id");
      await supabase.from("families").insert({
        f_id: fId,
        f_user_id: userId,
        ...familyRow,
        created_at: now,
      });
    }
  }

  const studyLevel = intOrNull(payload.studyLevel);
  const joiningDate = intOrNull(payload.joiningDate);
  const studyPlan = intOrNull(payload.studyPlan);
  const uniType = intOrNull(payload.uniType);
  const country = intOrNull(payload.country);
  const regUni = intOrNull(payload.regUni);
  const uniRegName = strOrEmpty(payload.uniRegName);
  const states = csvIds(payload.states);
  if (studyLevel || joiningDate || studyPlan || uniType || country || states || uniRegName || regUni) {
    const prefRow = {
      up_pathway: studyLevel && studyLevel > 0 ? studyLevel : null,
      up_start: joiningDate && joiningDate > 0 ? joiningDate : null,
      up_location: studyPlan && studyPlan > 0 ? studyPlan : null,
      up_state: states || null,
      up_country: country && country > 0 ? country : null,
      up_type: uniType && uniType > 0 ? uniType : null,
      up_is_fee_paid: regUni === 1 || regUni === 2 ? regUni : null,
      up_uni_name: uniRegName || null,
      updated_at: now,
    };
    const { data: existingPref } = await supabase
      .from("university_preferences")
      .select("up_id")
      .eq("up_user_id", userId)
      .order("up_id", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (existingPref?.up_id) {
      await supabase.from("university_preferences").update(prefRow).eq("up_id", existingPref.up_id);
    } else {
      const upId = await nextSerialId(supabase, "university_preferences", "up_id");
      await supabase.from("university_preferences").insert({
        up_id: upId,
        up_user_id: userId,
        ...prefRow,
        created_at: now,
      });
    }
  }

  const subjects = payload.subjects ?? [];
  const cgpa = typeof payload.cgpa === "number" && Number.isFinite(payload.cgpa) ? payload.cgpa : null;
  const resultType = intOrNull(payload.resultType) ?? 1;
  const hasSubjectGrades = subjects.some((subject) => subject.id > 0 && Number(subject.gradeId) > 0);
  if (hasSubjectGrades || (cgpa != null && levelId)) {
    await supabase
      .from("results")
      .update({ r_status: 0, updated_at: now })
      .eq("r_user_id", userId)
      .eq("r_status", 1);

    if (hasSubjectGrades) {
      for (const subject of subjects) {
        const gradeId = Number(subject.gradeId);
        if (!(subject.id > 0) || !(gradeId > 0)) continue;
        const rId = await nextSerialId(supabase, "results", "r_id");
        await supabase.from("results").insert({
          r_id: rId,
          r_user_id: userId,
          r_subject_id: subject.id,
          r_grade: gradeId,
          r_status: 1,
          r_type: resultType,
          r_grade_type: 1,
          r_cgpa: null,
          created_at: now,
          updated_at: now,
        });
      }
    } else if (cgpa != null) {
      const rId = await nextSerialId(supabase, "results", "r_id");
      await supabase.from("results").insert({
        r_id: rId,
        r_user_id: userId,
        r_subject_id: 0,
        r_grade: 0,
        r_status: 1,
        r_type: resultType,
        r_grade_type: 2,
        r_cgpa: String(cgpa),
        created_at: now,
        updated_at: now,
      });
    }
  }

  return { status: true as const };
}
