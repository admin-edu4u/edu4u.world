import { NextResponse } from "next/server";
import { formatMalaysianPhoneInternational } from "@/lib/phone";
import { requireMemberUserId } from "@/lib/member/requireMember";
import { createServiceClient } from "@/lib/supabase/server";

function pad2(value: unknown): string {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return "";
  return String(Math.trunc(n)).padStart(2, "0");
}

function year4(value: unknown): string {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 1900) return "";
  return String(Math.trunc(n));
}

function displayName(row: {
  fullname?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  username?: string | null;
}): string {
  const fullname = row.fullname?.trim() || "";
  if (fullname) return fullname;
  const firstLast = [row.first_name, row.last_name]
    .map((v) => (typeof v === "string" ? v.trim() : ""))
    .filter(Boolean)
    .join(" ");
  if (firstLast) return firstLast;
  const username = row.username?.trim() || "";
  if (username && !username.includes("@")) return username;
  return "";
}

export async function GET() {
  const userId = await requireMemberUserId();
  if (!userId) {
    return NextResponse.json({ status: false }, { status: 401 });
  }

  const db = createServiceClient();
  const [student, academic, family] = await Promise.all([
    db
      .from("app_users")
      .select(
        "fullname,first_name,last_name,username,email,contact_code,contact_no,gender,dob_day,dob_month,dob_year,is_malaysian",
      )
      .eq("id", userId)
      .maybeSingle(),
    db
      .from("academics")
      .select("a_qualification,a_school,is_malaysian")
      .eq("a_user_id", userId)
      .order("a_id", { ascending: false })
      .limit(1)
      .maybeSingle(),
    db
      .from("families")
      .select("f_income")
      .eq("f_user_id", userId)
      .order("f_id", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  if (student.error || !student.data) {
    return NextResponse.json({ status: false }, { status: 500 });
  }

  const u = student.data;
  const gender = Number(u.gender);
  const nationality = Number(academic.data?.is_malaysian || u.is_malaysian);
  const qualification = Number(academic.data?.a_qualification);
  const income = Number(family.data?.f_income);
  const rawPhone = `${u.contact_code ?? ""}${u.contact_no ?? ""}`.trim();
  const contact = rawPhone ? formatMalaysianPhoneInternational(rawPhone) || rawPhone : "";

  return NextResponse.json(
    {
      status: true,
      prefill: {
        name: displayName(u),
        email: (u.email ?? "").trim(),
        contact_no: contact,
        salutation: gender === 1 ? "Mr" : gender === 2 ? "Ms" : "",
        gender: gender === 1 || gender === 2 ? String(gender) : "",
        dob_date: pad2(u.dob_day),
        dob_month: pad2(u.dob_month),
        dob_year: year4(u.dob_year),
        nationality: nationality === 1 || nationality === 2 ? String(nationality) : "",
        qualification: Number.isFinite(qualification) && qualification > 0 ? String(qualification) : "",
        school_name: (academic.data?.a_school ?? "").trim(),
        income: income === 1 || income === 2 || income === 3 ? String(income) : "",
      },
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
