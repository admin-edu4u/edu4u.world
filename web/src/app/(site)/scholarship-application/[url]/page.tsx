import { createPublicClient } from "@/lib/supabase/server";
import { notFound } from "next/navigation";
import { getLocale } from "@/lib/i18n/locale";
import { getLocalized, pickLocalizedFields } from "@/lib/i18n/cms";
import { CMS_I18N_FIELDS } from "@/lib/admin/cmsFields";
import ScholarshipApplicationClient from "./ScholarshipApplicationClient";

type Params = { url: string };

function displayScholarshipName(title: string) {
  return title
    .replace(/\.(pdf|docx?)$/i, "")
    .replace(/_+/g, " ")
    .replace(/\s*page\s*\(\d+\)/gi, "")
    .replace(/\s*\(\d+\)\s*$/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export default async function ScholarshipApplicationPage({ params }: { params: Promise<Params> }) {
  const { url } = await params;
  const supabase = createPublicClient();
  const locale = await getLocale();

  let { data: rawScholarship } = await supabase
    .from("scholarships")
    .select("s_id,s_url_code,s_title,s_uni_id,s_level_id,s_study_field,s_is_corporate,i18n")
    .eq("s_url_code", url)
    .eq("s_status", 1)
    .maybeSingle();

  if (!rawScholarship && /^\d+$/.test(url)) {
    const { data } = await supabase
      .from("scholarships")
      .select("s_id,s_url_code,s_title,s_uni_id,s_level_id,s_study_field,s_is_corporate,i18n")
      .eq("s_id", Number(url))
      .eq("s_status", 1)
      .maybeSingle();
    rawScholarship = data;
  }

  if (!rawScholarship || !rawScholarship.s_uni_id) notFound();

  const scholarship = pickLocalizedFields(rawScholarship, CMS_I18N_FIELDS.scholarship, locale);

  const { data: rawUni } = await supabase
    .from("universities")
    .select("u_id,u_name,i18n")
    .eq("u_status", 1)
    .eq("u_id", scholarship.s_uni_id)
    .single();

  if (!rawUni) notFound();
  const universityName = getLocalized(rawUni, "u_name", locale) || "";

  const [{ data: courses }, { data: qualifications }] = await Promise.all([
    supabase
      .from("courses")
      .select("c_id,c_name,c_level,c_sub_cat,i18n")
      .eq("c_uni", scholarship.s_uni_id)
      .eq("c_status", 1)
      .order("c_name"),
    supabase
      .from("qualification_level")
      .select("q_id,q_level")
      .eq("q_status", 1)
      .order("q_id"),
  ]);

  const courseOptions = (courses || []).map((course) => {
    const localized = pickLocalizedFields(course, CMS_I18N_FIELDS.course, locale);
    return {
      id: course.c_id,
      name: localized.c_name || course.c_name || `Course ${course.c_id}`,
      level: course.c_level,
      subCat: course.c_sub_cat,
    };
  });

  const preferredLevels = String(scholarship.s_level_id || "")
    .split(",")
    .map((item: string) => item.trim())
    .filter(Boolean);
  const preferredFields = String(scholarship.s_study_field || "")
    .split(",")
    .map((item: string) => item.trim())
    .filter(Boolean);

  return (
    <div className="edu-form-page">
      <ScholarshipApplicationClient
        scholarshipName={displayScholarshipName(scholarship.s_title || "")}
        universityId={rawUni.u_id}
        universityName={universityName}
        courses={courseOptions}
        qualifications={qualifications || []}
        preferredLevels={preferredLevels}
        preferredFields={preferredFields}
      />
    </div>
  );
}
