import { createPublicClient } from "@/lib/supabase/server";
import { notFound } from "next/navigation";
import CourseApplicationForm from "./CourseApplicationForm";
import { getLocale } from "@/lib/i18n/locale";
import { getLocalized, pickLocalizedFields } from "@/lib/i18n/cms";
import { CMS_I18N_FIELDS } from "@/lib/admin/cmsFields";

interface Props {
  params: Promise<{ url: string }>;
}

export default async function CourseApplicationPage({ params }: Props) {
  const { url } = await params;
  const supabase = createPublicClient();
  const locale = await getLocale();

  let { data: rawCourse } = await supabase
    .from("courses")
    .select("c_id, c_name, c_uni, c_url_code, i18n")
    .eq("c_url_code", url)
    .eq("c_status", 1)
    .maybeSingle();

  // Compare/university cards may link by numeric ID when c_url_code differs from c_id.
  if (!rawCourse && /^\d+$/.test(url)) {
    const { data } = await supabase
      .from("courses")
      .select("c_id, c_name, c_uni, c_url_code, i18n")
      .eq("c_id", Number(url))
      .eq("c_status", 1)
      .maybeSingle();
    rawCourse = data;
  }

  if (!rawCourse) notFound();
  const course = pickLocalizedFields(rawCourse, CMS_I18N_FIELDS.course, locale);

  const { data: rawUni } = await supabase
    .from("universities")
    .select("u_name, i18n")
    .eq("u_status", 1)
    .eq("u_id", course.c_uni)
    .single();
  const university = rawUni
    ? { u_name: getLocalized(rawUni, "u_name", locale) }
    : null;

  const { data: qualifications } = await supabase
    .from("qualification_level")
    .select("q_id, q_level")
    .eq("q_status", 1)
    .order("q_id");

  return (
    <div className="edu-form-page">
      <CourseApplicationForm
        courseId={course.c_id}
        courseName={course.c_name}
        universityId={course.c_uni}
        universityName={university?.u_name ?? ""}
        qualifications={qualifications ?? []}
      />
    </div>
  );
}
