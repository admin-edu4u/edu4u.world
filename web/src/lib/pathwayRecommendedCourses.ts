import type { SupabaseClient } from "@supabase/supabase-js";
import { CDN } from "@/lib/cdn";
import type { Locale } from "@/lib/i18n/config";
import { getLocalized, type CmsI18n } from "@/lib/i18n/cms";
import { formatMoney } from "@/lib/money";
import { ptptnInstitution, type PtptnCourse } from "@/lib/pathwayPtptn";
import { catalogueMetadata } from "@/lib/programmeCatalogue";
import {
  selectEligiblePathwayCourses,
  type PathwayCourseFilters,
} from "@/lib/pathwayCourseEligibility";

export type { PathwayCourseFilters } from "@/lib/pathwayCourseEligibility";
export { budgetMax, selectEligiblePathwayCourses } from "@/lib/pathwayCourseEligibility";

const INTAKE_MONTHS = [
  "",
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export type RecommendedCourseRow = {
  id: number;
  url_code: string;
  name: string;
  uni_name: string;
  uni_logo: string;
  duration: string;
  intake: string;
  intakeMonths: string[];
  ttl_fees: string;
  amount: number;
  uni_id: number;
  ptptn: PtptnCourse;
};

type CourseRecord = {
  c_id: number;
  c_url_code: string | null;
  c_name: string;
  c_intake: string | null;
  c_duration: number | null;
  c_amount: number | null;
  c_uni: number;
  c_sub_cat: number | null;
  c_level: number;
  c_is_malaysian: number;
  i18n?: CmsI18n | null;
};

function formatDuration(months: number): string {
  const years = months / 12;
  if (years === Math.floor(years)) {
    const y = Math.floor(years);
    return `${y} ${y === 1 ? "Year" : "Years"}`;
  }
  return `${years.toFixed(1)} Years`;
}

function formatIntake(intake: string): string[] {
  return (intake || "")
    .split(",")
    .map((m) => INTAKE_MONTHS[Number.parseInt(m.trim(), 10)] || "")
    .filter(Boolean);
}

async function subCatIdsForCharacter(
  supabase: SupabaseClient,
  characterId: number,
): Promise<number[]> {
  const { data } = await supabase
    .from("sub_cats")
    .select("sc_id, sc_character")
    .eq("sc_status", 1);

  const ids: number[] = [];
  for (const row of data ?? []) {
    const raw = row.sc_character;
    if (raw == null || raw === "") continue;
    if (Number(raw) === characterId || String(raw) === String(characterId)) {
      ids.push(row.sc_id);
    }
  }
  return ids;
}

function nameSearchToken(name: string): string | null {
  const cleaned = name.replace(/[^a-zA-Z0-9\s-]/g, " ").trim();
  if (cleaned.length < 4) return null;
  return cleaned.slice(0, 80);
}

export async function fetchPathwayRecommendedCourses(
  supabase: SupabaseClient,
  filters: PathwayCourseFilters,
  locale: Locale,
): Promise<RecommendedCourseRow[]> {
  const subCatIds = await subCatIdsForCharacter(supabase, filters.characterId);
  const courseMap = new Map<number, CourseRecord>();

  if (subCatIds.length > 0) {
    const { data } = await supabase
      .from("courses")
      .select("c_id,c_url_code,c_name,c_intake,c_duration,c_amount,c_uni,c_sub_cat,c_level,c_is_malaysian,i18n")
      .eq("c_status", 1)
      .in("c_sub_cat", subCatIds);
    for (const row of data ?? []) courseMap.set(row.c_id, row as CourseRecord);
  }

  const { data: character } = await supabase
    .from("characters")
    .select("c_name")
    .eq("c_id", filters.characterId)
    .maybeSingle();
  const token = character?.c_name ? nameSearchToken(character.c_name) : null;
  if (token) {
    const { data } = await supabase
      .from("courses")
      .select("c_id,c_url_code,c_name,c_intake,c_duration,c_amount,c_uni,c_sub_cat,c_level,c_is_malaysian,i18n")
      .eq("c_status", 1)
      .ilike("c_name", `%${token}%`);
    for (const row of data ?? []) courseMap.set(row.c_id, row as CourseRecord);
  }

  const courses = [...courseMap.values()];
  if (!courses.length) return [];

  const uniIds = [...new Set(courses.map((c) => c.c_uni).filter(Boolean))];
  const { data: unis } = await supabase
    .from("universities")
    .select("u_id,u_name,u_logo,u_state,u_country,u_type,i18n")
    .eq("u_status", 1)
    .in("u_id", uniIds);

  const uniMap = new Map((unis ?? []).map((u) => [u.u_id, u]));
  const candidates = [];

  for (const c of courses) {
    const uni = uniMap.get(c.c_uni);
    if (!uni) continue;

    const institution = ptptnInstitution(uni.u_type, catalogueMetadata(uni.i18n)?.key);
    const intakeMonths = formatIntake(c.c_intake || "");
    const row: RecommendedCourseRow = {
      id: c.c_id,
      url_code: c.c_url_code || String(c.c_id),
      name: getLocalized(c, "c_name", locale) || c.c_name,
      uni_name: getLocalized(uni, "u_name", locale) || uni.u_name,
      uni_logo: uni.u_logo ? `${CDN}/images/university/logo/${uni.u_logo}` : "",
      duration: formatDuration(c.c_duration || 0),
      intake: intakeMonths.join(" "),
      intakeMonths,
      ttl_fees: formatMoney(c.c_amount || 0),
      amount: c.c_amount || 0,
      uni_id: c.c_uni,
      ptptn: {
        level: c.c_level,
        title: c.c_name,
        institution,
        institutionName: uni.u_name,
        domestic: uni.u_country > 0 ? uni.u_country === 129 : null,
        months: c.c_duration || 0,
      },
    };
    candidates.push({
      ...row,
      level: c.c_level,
      malaysianFlag: c.c_is_malaysian,
      state: uni.u_state || 0,
      country: uni.u_country || 0,
      institution,
    });
  }

  return selectEligiblePathwayCourses(candidates, filters);
}

export function countUniversities(courses: RecommendedCourseRow[]): number {
  return new Set(courses.map((c) => c.uni_id)).size;
}
