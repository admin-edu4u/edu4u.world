import { NextResponse } from "next/server";
import { ageInMalaysia } from "@/lib/birthday";
import { requireMemberUserId } from "@/lib/member/requireMember";
import { ptptnIncomeBand, type PtptnStudentProfile } from "@/lib/pathwayPtptn";
import { createServiceClient } from "@/lib/supabase/server";

export async function GET() {
  const userId = await requireMemberUserId();
  if (!userId) return NextResponse.json({ status: false }, { status: 401 });

  const db = createServiceClient();
  const [student, academic, family, results] = await Promise.all([
    db.from("app_users").select("dob_day,dob_month,dob_year,is_malaysian").eq("id", userId).maybeSingle(),
    db.from("academics").select("a_qualification,is_malaysian").eq("a_user_id", userId).order("a_id", { ascending: false }).limit(1).maybeSingle(),
    db.from("families").select("f_income").eq("f_user_id", userId).order("f_id", { ascending: false }).limit(1).maybeSingle(),
    db.from("results").select("r_grade_type,r_subject_id,r_type,r_grade,r_cgpa").eq("r_user_id", userId).eq("r_status", 1).order("r_id", { ascending: false }),
  ]);
  if (!student.data || [student, academic, family, results].some((read) => read.error)) {
    return NextResponse.json({ status: false }, { status: 500 });
  }

  const citizenship = Number(academic.data?.is_malaysian || student.data.is_malaysian);
  const levelId = Number(academic.data?.a_qualification) || undefined;
  const profile: PtptnStudentProfile = {
    levelId,
    age: ageInMalaysia(Number(student.data.dob_day), Number(student.data.dob_month), Number(student.data.dob_year)),
    malaysian: citizenship === 1 ? true : citizenship === 2 ? false : undefined,
    incomeAtMost8000: ptptnIncomeBand(Number(family.data?.f_income)),
  };
  const rows = results.data ?? [];
  const latest = rows[0];
  if (levelId && latest) {
    profile.resultType = Number(latest.r_type) || undefined;
    if (latest.r_grade_type === 2 && latest.r_cgpa != null && String(latest.r_cgpa).trim()) {
      const cgpa = Number(latest.r_cgpa);
      if (cgpa >= 0 && cgpa <= 4) profile.cgpa = cgpa;
    } else {
      const bySubject = new Map<number, number>();
      for (const row of rows) {
        if (row.r_grade_type === 1 && row.r_type === latest.r_type && row.r_subject_id > 0 && row.r_grade > 0 && !bySubject.has(row.r_subject_id)) {
          bySubject.set(row.r_subject_id, row.r_grade);
        }
      }
      if (bySubject.size > 0) {
        const gradeIds = [...new Set(bySubject.values())];
        profile.gradeIds = gradeIds;
        const { data: grades, error } = await db.from("subject_grades").select("sg_id,sg_grade")
          .eq("sg_s_id", levelId).in("sg_id", gradeIds);
        if (error) return NextResponse.json({ status: false }, { status: 500 });
        const byId = new Map((grades ?? []).map((row) => [row.sg_id, row.sg_grade]));
        profile.grades = gradeIds.flatMap((id) => byId.get(id) == null ? [] : [String(byId.get(id))]);
      }
    }
  }

  return NextResponse.json({ status: true, profile }, { headers: { "Cache-Control": "private, no-store" } });
}
