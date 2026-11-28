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

export type RecommendedCourseFee = {
  name: string;
  amount: number;
};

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
  fees: RecommendedCourseFee[];
  scholarshipDiscount: number;
  grossTotal: number;
  netTotal: number;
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
  c_main_cat: number | null;
  c_sub_cat: number | null;
  c_level: number;
  c_is_malaysian: number;
  i18n?: CmsI18n | null;
};

function matchesScholarshipScope(value: unknown, id: unknown) {
  const ids = String(value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  return ids.length === 0 || ids.includes(String(id));
}

function scholarshipAwardValue(
  tuition: number,
  discount: {
    sd_percentage: number | null;
    sd_amt: number | null;
    sd_is_amt: number | null;
    sd_is_manual: number | null;
  },
) {
  if (Number(discount.sd_is_manual)) return 0;
  const value = Number(discount.sd_is_amt)
    ? Number(discount.sd_amt)
    : tuition > 0
      ? tuition * Math.min(100, Number(discount.sd_percentage) || 0) / 100
      : 0;
  if (!Number.isFinite(value) || value <= 0) return 0;
  return tuition > 0 ? Math.min(tuition, Math.round(value * 100) / 100) : Math.round(value * 100) / 100;
}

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

  const courseSelect =
    "c_id,c_url_code,c_name,c_intake,c_duration,c_amount,c_uni,c_main_cat,c_sub_cat,c_level,c_is_malaysian,i18n";

  if (subCatIds.length > 0) {
    const { data } = await supabase
      .from("courses")
      .select(courseSelect)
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
      .select(courseSelect)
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
  const fundingMeta = new Map<
    number,
    {
      level: number;
      mainCat: number | null;
      subCat: number | null;
      catalogue: ReturnType<typeof catalogueMetadata>;
    }
  >();

  for (const c of courses) {
    const uni = uniMap.get(c.c_uni);
    if (!uni) continue;

    const institution = ptptnInstitution(uni.u_type, catalogueMetadata(uni.i18n)?.key);
    const intakeMonths = formatIntake(c.c_intake || "");
    const amount = c.c_amount || 0;
    const row: RecommendedCourseRow = {
      id: c.c_id,
      url_code: c.c_url_code || String(c.c_id),
      name: getLocalized(c, "c_name", locale) || c.c_name,
      uni_name: getLocalized(uni, "u_name", locale) || uni.u_name,
      uni_logo: uni.u_logo ? `${CDN}/images/university/logo/${uni.u_logo}` : "",
      duration: formatDuration(c.c_duration || 0),
      intake: intakeMonths.join(" "),
      intakeMonths,
      ttl_fees: formatMoney(amount),
      amount,
      fees: [],
      scholarshipDiscount: 0,
      grossTotal: amount,
      netTotal: amount,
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
    fundingMeta.set(c.c_id, {
      level: c.c_level,
      mainCat: c.c_main_cat,
      subCat: c.c_sub_cat,
      catalogue: catalogueMetadata(c.i18n),
    });
    candidates.push({
      ...row,
      level: c.c_level,
      malaysianFlag: c.c_is_malaysian,
      state: uni.u_state || 0,
      country: uni.u_country || 0,
      institution,
    });
  }

  const eligible = selectEligiblePathwayCourses(candidates, filters);
  if (!eligible.length) return [];

  const eligibleIds = eligible.map((course) => course.id);
  const eligibleUniIds = [...new Set(eligible.map((course) => course.uni_id))];
  const feeItems: Record<number, RecommendedCourseFee[]> = {};
  const { data: courseFees } = await supabase
    .from("course_fees")
    .select("cf_c_id,cf_name,cf_amount")
    .eq("cf_status", 1)
    .in("cf_c_id", eligibleIds);
  for (const fee of courseFees ?? []) {
    (feeItems[fee.cf_c_id] ||= []).push({
      name: fee.cf_name,
      amount: Number(fee.cf_amount) || 0,
    });
  }

  const scholarshipsByUni: Record<
    number,
    { s_id: number; s_level_id: string | null; s_study_field: string | null }[]
  > = {};
  const discountsByScholarship: Record<
    number,
    { sd_percentage: number | null; sd_amt: number | null; sd_is_amt: number | null; sd_is_manual: number | null }[]
  > = {};
  if (eligibleUniIds.length) {
    const { data: scholarships } = await supabase
      .from("scholarships")
      .select("s_id,s_uni_id,s_level_id,s_study_field")
      .eq("s_status", 1)
      .in("s_uni_id", eligibleUniIds);
    for (const scholarship of scholarships ?? []) {
      (scholarshipsByUni[scholarship.s_uni_id] ||= []).push(scholarship);
    }
    const scholarshipIds = (scholarships ?? []).map((scholarship) => scholarship.s_id);
    if (scholarshipIds.length) {
      const { data: discounts } = await supabase
        .from("scholarship_discount")
        .select("sd_s_id,sd_percentage,sd_amt,sd_is_amt,sd_is_manual")
        .eq("sd_status", 1)
        .in("sd_s_id", scholarshipIds);
      for (const discount of discounts ?? []) {
        (discountsByScholarship[discount.sd_s_id] ||= []).push(discount);
      }
    }
  }

  return eligible.map((course) => {
    const meta = fundingMeta.get(course.id);
    const mainAmount = course.amount;
    const extras = (feeItems[course.id] || []).filter(
      (fee) => fee.amount > 0 && !(mainAmount > 0 && fee.amount === mainAmount),
    );
    const extrasTotal = extras.reduce((sum, fee) => sum + fee.amount, 0);
    const programme = meta?.catalogue;
    const tuition = programme?.amount("tuition") ?? mainAmount;
    let scholarshipUpTo = 0;
    const conditionalNet = programme?.amount("conditionalNet");
    if (conditionalNet != null && tuition > conditionalNet) {
      scholarshipUpTo = Math.max(scholarshipUpTo, tuition - conditionalNet);
    }
    for (const scholarship of scholarshipsByUni[course.uni_id] || []) {
      if (!matchesScholarshipScope(scholarship.s_level_id, meta?.level)) continue;
      if (
        !matchesScholarshipScope(scholarship.s_study_field, meta?.subCat) &&
        !matchesScholarshipScope(scholarship.s_study_field, meta?.mainCat)
      ) continue;
      for (const discount of discountsByScholarship[scholarship.s_id] || []) {
        scholarshipUpTo = Math.max(scholarshipUpTo, scholarshipAwardValue(tuition, discount));
      }
    }
    const grossTotal = mainAmount > 0 ? mainAmount + extrasTotal : 0;
    const scholarshipDiscount = Math.min(scholarshipUpTo, grossTotal);
    const netTotal = Math.max(0, grossTotal - scholarshipDiscount);
    return {
      ...course,
      fees: extras,
      scholarshipDiscount,
      grossTotal,
      netTotal,
      ttl_fees: formatMoney(grossTotal > 0 ? netTotal : mainAmount),
    };
  });
}

export function countUniversities(courses: RecommendedCourseRow[]): number {
  return new Set(courses.map((c) => c.uni_id)).size;
}
