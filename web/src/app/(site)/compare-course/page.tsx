import { createPublicClient } from "@/lib/supabase/server";
import CompareCourseClient from "./CompareCourseClient";
import { getLocale } from "@/lib/i18n/locale";
import { pickLocalizedFields } from "@/lib/i18n/cms";
import { CMS_I18N_FIELDS } from "@/lib/admin/cmsFields";
import { catalogueFeeSummary, catalogueMetadata, readCataloguePages } from "@/lib/programmeCatalogue";
import { getDictionary, translate } from "@/lib/i18n/dictionaries";

export default async function CompareCoursePage() {
  const supabase = createPublicClient();
  const locale = await getLocale();
  const dict = await getDictionary(locale);
  const t = (key: string) => translate(dict, key);

  const courses = await readCataloguePages((start, end) => supabase
    .from("courses")
    .select("c_id,c_url_code,c_name,c_uni,c_level,c_duration,c_award,c_amount,c_main_cat,i18n")
    .eq("c_status", 1)
    .order("c_name").order("c_id").range(start, end));

  const uniIds = [
    ...new Set((courses || []).map((c) => c.c_uni).filter(Boolean)),
  ];
  const uniMap: Record<number, { u_name: string; u_addr: string | null }> = {};
  if (uniIds.length) {
    const { data: unis } = await supabase
      .from("universities")
      .select("u_id,u_name,u_addr,i18n")
        .eq("u_status", 1)
      .in("u_id", uniIds);
    for (const u of unis || []) {
      const localized = pickLocalizedFields(u, CMS_I18N_FIELDS.university, locale);
      uniMap[u.u_id] = { u_name: localized.u_name, u_addr: localized.u_addr };
    }
  }

  const categoryIds = [...new Set((courses || []).map((c) => c.c_main_cat).filter(Boolean))];
  const { data: categories } = categoryIds.length
    ? await supabase.from("categories").select("c_id,c_name,i18n").eq("c_status", 1).in("c_id", categoryIds)
    : { data: [] as { c_id: number; c_name: string; i18n?: null }[] };
  const categoryMap = new Map<number, string>((categories || []).map((category) => [category.c_id, String(pickLocalizedFields(category, CMS_I18N_FIELDS.category, locale).c_name || "")]));

  const flatCourses = (courses || []).map((c) => {
    const localized = pickLocalizedFields(c, CMS_I18N_FIELDS.course, locale);
    const programme = catalogueMetadata(c.i18n);
    const quote = catalogueFeeSummary(programme, localized.c_amount, t);
    return {
      c_id: localized.c_id,
      c_url_code: localized.c_url_code,
      c_name: localized.c_name,
      c_uni: localized.c_uni,
      c_level: localized.c_level,
      c_duration: localized.c_duration,
      c_award: localized.c_award,
      fieldOfStudy: categoryMap.get(c.c_main_cat) || "",
      awardingInstitution: uniMap[c.c_uni]?.u_name ?? "",
      c_amount: localized.c_amount,
      catalogueLevel: programme?.text("level"),
      catalogueDuration: programme?.text("duration"),
      campus: programme?.text("variant") || programme?.text("campus"),
      feeYear: quote.year,
      feeBasis: quote.basis,
      feeDisplay: programme && quote.value !== "—" ? `${quote.value} · ${quote.label}` : quote.value,
      u_name: uniMap[c.c_uni]?.u_name ?? "",
      u_country: "Malaysia",
      u_state: "",
    };
  });

  return <CompareCourseClient allCourses={flatCourses} />;
}
