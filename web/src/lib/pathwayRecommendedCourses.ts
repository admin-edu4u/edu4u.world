import type { SupabaseClient } from "@supabase/supabase-js";
import { CDN } from "@/lib/cdn";
import type { Locale } from "@/lib/i18n/config";
import { getLocalized, type CmsI18n } from "@/lib/i18n/cms";
import { formatMoney } from "@/lib/money";
import { ptptnInstitution, type PtptnCourse } from "@/lib/pathwayPtptn";
import { catalogueFeeSummary, catalogueMetadata } from "@/lib/programmeCatalogue";
import {
  selectEligiblePathwayCourses,
  type PathwayCourseFilters,
} from "@/lib/pathwayCourseEligibility";
import {
  gradeIdFromCgpa,
  resolveScholarshipAward,
  type ScholarshipAwardProfile,
  type ScholarshipDiscountTier,
} from "@/lib/scholarshipAward";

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
  /** True when the discount is grade-matched; false/undefined means published max / up to. */
  scholarshipEligible?: boolean;
  grossTotal: number;
  netTotal: number;
  uni_id: number;
  ptptn: PtptnCourse;
  /** Closest Pathway360 fit shown because nothing was within budget. */
  suggested?: boolean;
};

export type PathwayRecommendedCoursesResult = {
  list: RecommendedCourseRow[];
  suggested: boolean;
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
  // sc_character is stored as a scalar id in practice; also accept text equality.
  const { data } = await supabase
    .from("sub_cats")
    .select("sc_id, sc_character")
    .eq("sc_status", 1)
    .or(`sc_character.eq.${characterId},sc_character.eq.${String(characterId)}`);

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

function computeFunding(
  course: {
    id: number;
    amount: number;
    uni_id: number;
  },
  meta: {
    level: number;
    mainCat: number | null;
    subCat: number | null;
    catalogue: ReturnType<typeof catalogueMetadata>;
  } | undefined,
  feeItems: Record<number, RecommendedCourseFee[]>,
  scholarshipsByUni: Record<
    number,
    { s_id: number; s_level_id: string | null; s_study_field: string | null }[]
  >,
  discountsByScholarship: Record<number, ScholarshipDiscountTier[]>,
  awardProfile: ScholarshipAwardProfile | null,
) {
  const mainAmount = course.amount;
  const extras = (feeItems[course.id] || []).filter(
    (fee) => fee.amount > 0 && !(mainAmount > 0 && fee.amount === mainAmount),
  );
  const extrasTotal = extras.reduce((sum, fee) => sum + fee.amount, 0);
  const programme = meta?.catalogue;
  const tuition = programme?.amount("tuition") ?? mainAmount;
  const discounts: ScholarshipDiscountTier[] = [];
  for (const scholarship of scholarshipsByUni[course.uni_id] || []) {
    if (!matchesScholarshipScope(scholarship.s_level_id, meta?.level)) continue;
    if (
      !matchesScholarshipScope(scholarship.s_study_field, meta?.subCat) &&
      !matchesScholarshipScope(scholarship.s_study_field, meta?.mainCat)
    ) continue;
    discounts.push(...(discountsByScholarship[scholarship.s_id] || []));
  }
  const grossTotal = mainAmount > 0 ? mainAmount + extrasTotal : 0;
  // Pathway360 always uses personalised eligibility (post-quiz).
  const award = resolveScholarshipAward(tuition, discounts, {
    mode: "eligible",
    profile: awardProfile,
    grossTotal,
  });
  const quote = catalogueFeeSummary(programme ?? null, mainAmount);
  return {
    fees: extras,
    scholarshipDiscount: award.scholarshipDiscount,
    scholarshipEligible: award.eligible,
    grossTotal,
    netTotal: award.netTotal,
    ttl_fees: grossTotal > 0
      ? formatMoney(award.netTotal)
      : mainAmount > 0
        ? formatMoney(mainAmount)
        : quote.value,
  };
}

async function resolveAwardProfile(
  supabase: SupabaseClient,
  profile: ScholarshipAwardProfile | null | undefined,
): Promise<ScholarshipAwardProfile | null> {
  if (!profile) return null;
  const next: ScholarshipAwardProfile = {
    levelId: profile.levelId,
    gradeIds: [...(profile.gradeIds || [])],
    cgpa: profile.cgpa,
  };
  if ((!next.gradeIds || next.gradeIds.length === 0) && next.cgpa != null && next.levelId) {
    const { data } = await supabase
      .from("subject_grades")
      .select("sg_id,sg_grade")
      .eq("sg_s_id", next.levelId)
      .eq("sg_status", 1);
    const mapped = gradeIdFromCgpa(next.cgpa, data || []);
    if (mapped) next.gradeIds = [mapped];
  }
  return next;
}

export async function fetchPathwayRecommendedCourses(
  supabase: SupabaseClient,
  filters: PathwayCourseFilters,
  locale: Locale,
): Promise<PathwayRecommendedCoursesResult> {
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
  if (!courses.length) return { list: [], suggested: false };

  const uniIds = [...new Set(courses.map((c) => c.c_uni).filter(Boolean))];
  const { data: unis } = await supabase
    .from("universities")
    .select("u_id,u_name,u_logo,u_state,u_country,u_type,i18n")
    .eq("u_status", 1)
    .in("u_id", uniIds);

  const uniMap = new Map((unis ?? []).map((u) => [u.u_id, u]));
  const draftCandidates: Array<{
    row: RecommendedCourseRow;
    level: number;
    malaysianFlag: number;
    state: number;
    country: number;
    institution: ReturnType<typeof ptptnInstitution>;
    listedAmount: number;
    intakeMonths: string[];
  }> = [];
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
    const catalogue = catalogueMetadata(c.i18n);
    const listedAmount = c.c_amount || 0;
    const catalogueTuition = catalogue?.amount("tuition")
      ?? (catalogue?.text("feeKind") === "annual" ? catalogue.amount("annualTuition") : null)
      ?? (catalogue?.text("feeKind") === "partial" ? catalogue.amount("feePartial") : null)
      ?? null;
    const amount = listedAmount > 0 ? listedAmount : catalogueTuition || 0;
    // Skip fee stubs so Pathway never recommends RM0 courses.
    if (!(amount > 0)) continue;
    const catalogueDuration = catalogue?.text("duration")?.trim() || "";
    const duration = catalogueDuration && !/^not confirmed$/i.test(catalogueDuration)
      ? catalogueDuration
      : c.c_duration && c.c_duration > 0
        ? formatDuration(c.c_duration)
        : "—";
    const months = c.c_duration && c.c_duration > 0
      ? c.c_duration
      : (() => {
          const match = catalogueDuration.match(/(\d+(?:\.\d+)?)\s*years?/i);
          return match ? Math.round(Number(match[1]) * 12) : 0;
        })();
    const row: RecommendedCourseRow = {
      id: c.c_id,
      url_code: c.c_url_code || String(c.c_id),
      name: getLocalized(c, "c_name", locale) || c.c_name,
      uni_name: getLocalized(uni, "u_name", locale) || uni.u_name,
      uni_logo: uni.u_logo ? `${CDN}/images/university/logo/${uni.u_logo}` : "",
      duration,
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
        months,
      },
    };
    fundingMeta.set(c.c_id, {
      level: c.c_level,
      mainCat: c.c_main_cat,
      subCat: c.c_sub_cat,
      catalogue,
    });
    draftCandidates.push({
      row,
      level: c.c_level,
      malaysianFlag: c.c_is_malaysian,
      state: uni.u_state || 0,
      country: uni.u_country || 0,
      institution,
      listedAmount: amount,
      intakeMonths,
    });
  }

  if (!draftCandidates.length) return { list: [], suggested: false };

  const allIds = draftCandidates.map((item) => item.row.id);
  const allUniIds = [...new Set(draftCandidates.map((item) => item.row.uni_id))];
  const feeItems: Record<number, RecommendedCourseFee[]> = {};
  const { data: courseFees } = await supabase
    .from("course_fees")
    .select("cf_c_id,cf_name,cf_amount")
    .eq("cf_status", 1)
    .in("cf_c_id", allIds);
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
  const discountsByScholarship: Record<number, ScholarshipDiscountTier[]> = {};
  if (allUniIds.length) {
    const { data: scholarships } = await supabase
      .from("scholarships")
      .select("s_id,s_uni_id,s_level_id,s_study_field")
      .eq("s_status", 1)
      .in("s_uni_id", allUniIds);
    for (const scholarship of scholarships ?? []) {
      (scholarshipsByUni[scholarship.s_uni_id] ||= []).push(scholarship);
    }
    const scholarshipIds = (scholarships ?? []).map((scholarship) => scholarship.s_id);
    if (scholarshipIds.length) {
      const { data: discounts } = await supabase
        .from("scholarship_discount")
        .select("sd_s_id,sd_level_id,sd_count,sd_grade,sd_is_above,sd_percentage,sd_amt,sd_is_amt,sd_is_manual,sd_desc")
        .eq("sd_status", 1)
        .in("sd_s_id", scholarshipIds);
      for (const discount of discounts ?? []) {
        (discountsByScholarship[discount.sd_s_id] ||= []).push(discount);
      }
    }
  }

  const awardProfile = await resolveAwardProfile(supabase, filters.awardProfile);
  const listedAmountById = new Map(
    draftCandidates.map((item) => [item.row.id, item.listedAmount] as const),
  );

  // Budget uses net fee after scholarships / catalogue discounts.
  const candidates = draftCandidates.map((item) => {
    const funding = computeFunding(
      item.row,
      fundingMeta.get(item.row.id),
      feeItems,
      scholarshipsByUni,
      discountsByScholarship,
      awardProfile,
    );
    const funded: RecommendedCourseRow = {
      ...item.row,
      ...funding,
    };
    return {
      ...funded,
      // Eligibility / ranking amount is net after discounts (RM0 after a full award still fits budget).
      amount: funding.grossTotal > 0 ? funding.netTotal : item.listedAmount,
      level: item.level,
      malaysianFlag: item.malaysianFlag,
      state: item.state,
      country: item.country,
      institution: item.institution,
      intakeMonths: item.intakeMonths,
    };
  });

  const selection = selectEligiblePathwayCourses(candidates, filters);
  if (!selection.rows.length) return { list: [], suggested: false };

  const list = selection.rows.map((course) => ({
    ...course,
    amount: listedAmountById.get(course.id) ?? course.amount,
    suggested: selection.suggested || undefined,
  }));

  return { list, suggested: selection.suggested };
}

export function countUniversities(courses: RecommendedCourseRow[]): number {
  return new Set(courses.map((c) => c.uni_id)).size;
}
