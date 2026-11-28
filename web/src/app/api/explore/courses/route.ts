import { NextRequest, NextResponse } from "next/server";
import { createPublicClient } from "@/lib/supabase/server";
import { CDN } from "@/lib/cdn";
import { getLocale } from "@/lib/i18n/locale";
import { getLocalized, parseCmsI18n, type CmsI18n } from "@/lib/i18n/cms";
import { formatMoney } from "@/lib/money";
import { catalogueFeeSummary, catalogueMetadata } from "@/lib/programmeCatalogue";
import { getDictionary, translate } from "@/lib/i18n/dictionaries";

const PAGE_SIZE = 6;
const SCAN_BATCH = 48;

type CourseRow = {
  c_id: number;
  c_url_code: string | null;
  c_name: string | null;
  c_intake: string | null;
  c_duration: number;
  c_amount: number;
  c_uni: number;
  c_main_cat: number | null;
  c_sub_cat: number | null;
  c_level: number | null;
  i18n?: CmsI18n | null;
};

function formatDuration(months: number): string {
  const years = months / 12;
  if (years === Math.floor(years)) {
    return `${Math.floor(years)} ${Math.floor(years) === 1 ? "Year" : "Years"}`;
  }
  return `${years.toFixed(1)} Years`;
}

function formatIntake(intake: string): string {
  const MONTHS = [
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
  return (intake || "")
    .split(",")
    .map((m) => MONTHS[parseInt(m, 10)] || "")
    .filter(Boolean)
    .join(" ");
}

function matchesScholarshipScope(value: unknown, id: unknown) {
  const ids = String(value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  return ids.length === 0 || ids.includes(String(id));
}

function scholarshipAwardValue(
  tuition: number,
  discount: { sd_percentage: number | null; sd_amt: number | null; sd_is_amt: number | null; sd_is_manual: number | null },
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

function matchesIntakeMonths(intake: string | null, months: string[]) {
  if (!months.length) return true;
  const intakeMonths = String(intake || "")
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
  return months.some((month) => intakeMonths.includes(month));
}

export async function GET(req: NextRequest) {
  const supabase = createPublicClient();
  const locale = await getLocale();
  const dict = await getDictionary(locale);
  const t = (key: string) => translate(dict, key);
  const { searchParams } = new URL(req.url);

  const search = searchParams.get("search") || "";
  const sort = searchParams.get("sort") || "1";
  const page = Math.max(1, Number(searchParams.get("page") || 1) || 1);
  const limit = Math.min(24, Math.max(1, Number(searchParams.get("limit") || PAGE_SIZE) || PAGE_SIZE));
  const level = searchParams.getAll("level[]");
  const country = searchParams.getAll("country[]");
  const state = searchParams.getAll("state[]");
  const feeRanges = searchParams.getAll("fee[]");
  const durationYears = searchParams.getAll("duration[]");
  const months = searchParams.getAll("month[]");
  const studyField = searchParams.getAll("study_field[]");
  const offset = (page - 1) * limit;

  try {
    const feeFilters: { min: number; max: number }[] = [];
    feeRanges.forEach((v) => {
      const n = Number(v);
      if (n === 1) feeFilters.push({ min: 0, max: 20000 });
      else if (n === 2) feeFilters.push({ min: 20001, max: 40000 });
      else if (n === 3) feeFilters.push({ min: 40001, max: 60000 });
      else if (n === 4) feeFilters.push({ min: 60001, max: 80000 });
      else if (n === 5) feeFilters.push({ min: 80001, max: 100000 });
      else if (n === 6) feeFilters.push({ min: 100001, max: 99999999 });
    });

    let uniIds: number[] | null = null;
    if (country.length || state.length) {
      let uniQuery = supabase.from("universities").select("u_id").eq("u_status", 1);
      if (country.length) uniQuery = uniQuery.in("u_country", country.map(Number));
      if (state.length) uniQuery = uniQuery.in("u_state", state.map(Number));
      const { data: unis, error: uniFilterError } = await uniQuery;
      if (uniFilterError) throw uniFilterError;
      uniIds = (unis || []).map((uni) => uni.u_id);
      if (!uniIds.length) {
        return NextResponse.json({ status: true, list: [], page, limit, hasMore: false });
      }
    }

    const buildQuery = () => {
      let query = supabase
        .from("courses")
        .select(
          "c_id,c_url_code,c_name,c_intake,c_duration,c_amount,c_uni,c_main_cat,c_sub_cat,c_level,i18n",
        )
        .eq("c_status", 1);

      if (search) query = query.ilike("c_name", `%${search}%`);
      if (level.length) query = query.in("c_level", level.map(Number));
      if (studyField.length) query = query.in("c_main_cat", studyField.map(Number));
      if (uniIds) query = query.in("c_uni", uniIds);

      if (feeFilters.length === 1) {
        query = query.gte("c_amount", feeFilters[0].min).lte("c_amount", feeFilters[0].max);
      } else if (feeFilters.length > 1) {
        query = query.or(
          feeFilters
            .map((range) => `and(c_amount.gte.${range.min},c_amount.lte.${range.max})`)
            .join(","),
        );
      }

      if (durationYears.length) {
        query = query.or(
          durationYears
            .map((year) => {
              const n = Number(year);
              const min = n * 12 - 6;
              const max = n * 12 + 5;
              return `and(c_duration.gte.${min},c_duration.lte.${max})`;
            })
            .join(","),
        );
      }

      // Lowest-first skips unknown prices so zero-amount rows do not lead the list.
      if (sort !== "2") query = query.gt("c_amount", 0);
      return query
        .order("c_amount", { ascending: sort !== "2", nullsFirst: false })
        .order("c_id", { ascending: true });
    };

    const pageRows: CourseRow[] = [];
    let hasMore = false;

    if (!months.length) {
      const { data, error } = await buildQuery().range(offset, offset + limit);
      if (error) throw error;
      const rows = (data || []) as CourseRow[];
      hasMore = rows.length > limit;
      pageRows.push(...rows.slice(0, limit));
    } else {
      // Intake months are stored as csv, so scan in batches until this page is filled.
      let cursor = 0;
      let matched = 0;
      scan: for (;;) {
        const { data, error } = await buildQuery().range(cursor, cursor + SCAN_BATCH - 1);
        if (error) throw error;
        const batch = (data || []) as CourseRow[];
        if (!batch.length) break;

        for (const row of batch) {
          if (!matchesIntakeMonths(row.c_intake, months)) continue;
          if (matched < offset) {
            matched += 1;
            continue;
          }
          if (pageRows.length < limit) {
            pageRows.push(row);
            matched += 1;
            continue;
          }
          hasMore = true;
          break scan;
        }

        if (batch.length < SCAN_BATCH) break;
        cursor += SCAN_BATCH;
      }
    }

    if (!pageRows.length) {
      return NextResponse.json({ status: true, list: [], page, limit, hasMore: false });
    }

    const pageUniIds = [...new Set(pageRows.map((course) => course.c_uni).filter(Boolean))];
    const uniMap: Record<
      number,
      { u_name: string; u_logo: string | null; u_country: number; u_state: number }
    > = {};
    if (pageUniIds.length) {
      const { data: unis, error: uniError } = await supabase
        .from("universities")
        .select("u_id,u_name,u_logo,u_country,u_state,ch:i18n->ch,bm:i18n->bm")
        .eq("u_status", 1)
        .in("u_id", pageUniIds);
      if (uniError) throw uniError;
      for (const uni of unis || []) {
        uniMap[uni.u_id] = {
          ...uni,
          u_name: getLocalized({ ...uni, i18n: parseCmsI18n(uni) }, "u_name", locale),
        };
      }
    }

    const pageCourseIds = pageRows.map((course) => course.c_id);
    const feeItems: Record<number, { name: string; amount: number }[]> = {};
    const { data: courseFees, error: feeError } = await supabase
      .from("course_fees")
      .select("cf_c_id,cf_name,cf_amount")
      .eq("cf_status", 1)
      .in("cf_c_id", pageCourseIds);
    if (feeError) throw feeError;
    for (const fee of courseFees || []) {
      (feeItems[fee.cf_c_id] ||= []).push({ name: fee.cf_name, amount: Number(fee.cf_amount) || 0 });
    }

    const scholarshipsByUni: Record<
      number,
      { s_id: number; s_level_id: string | null; s_study_field: string | null }[]
    > = {};
    const discountsByScholarship: Record<
      number,
      { sd_percentage: number | null; sd_amt: number | null; sd_is_amt: number | null; sd_is_manual: number | null }[]
    > = {};
    if (pageUniIds.length) {
      const { data: scholarships, error: scholarshipError } = await supabase
        .from("scholarships")
        .select("s_id,s_uni_id,s_level_id,s_study_field")
        .eq("s_status", 1)
        .in("s_uni_id", pageUniIds);
      if (scholarshipError) throw scholarshipError;
      for (const scholarship of scholarships || []) {
        (scholarshipsByUni[scholarship.s_uni_id] ||= []).push(scholarship);
      }
      const scholarshipIds = (scholarships || []).map((scholarship) => scholarship.s_id);
      if (scholarshipIds.length) {
        const { data: discounts, error: discountError } = await supabase
          .from("scholarship_discount")
          .select("sd_s_id,sd_percentage,sd_amt,sd_is_amt,sd_is_manual")
          .eq("sd_status", 1)
          .in("sd_s_id", scholarshipIds);
        if (discountError) throw discountError;
        for (const discount of discounts || []) {
          (discountsByScholarship[discount.sd_s_id] ||= []).push(discount);
        }
      }
    }

    const list = pageRows.filter((course) => Boolean(uniMap[course.c_uni])).map((course) => {
      const uni = uniMap[course.c_uni];
      const programme = catalogueMetadata(course.i18n);
      const quote = catalogueFeeSummary(programme, course.c_amount, t);
      const mainAmount = Number(course.c_amount) || 0;
      const extras = (feeItems[course.c_id] || []).filter(
        (fee) => fee.amount > 0 && !(mainAmount > 0 && fee.amount === mainAmount),
      );
      const extrasTotal = extras.reduce((sum, fee) => sum + fee.amount, 0);
      const tuition = programme?.amount("tuition") ?? mainAmount;
      let scholarshipUpTo = 0;
      const conditionalNet = programme?.amount("conditionalNet");
      if (conditionalNet != null && tuition > conditionalNet) {
        scholarshipUpTo = Math.max(scholarshipUpTo, tuition - conditionalNet);
      }
      for (const scholarship of scholarshipsByUni[course.c_uni] || []) {
        if (!matchesScholarshipScope(scholarship.s_level_id, course.c_level)) continue;
        if (
          !matchesScholarshipScope(scholarship.s_study_field, course.c_sub_cat) &&
          !matchesScholarshipScope(scholarship.s_study_field, course.c_main_cat)
        ) continue;
        for (const discount of discountsByScholarship[scholarship.s_id] || []) {
          scholarshipUpTo = Math.max(scholarshipUpTo, scholarshipAwardValue(tuition, discount));
        }
      }
      const grossTotal = mainAmount > 0 ? mainAmount + extrasTotal : 0;
      const scholarshipDiscount = Math.min(scholarshipUpTo, grossTotal);
      const netTotal = Math.max(0, grossTotal - scholarshipDiscount);
      return {
        id: course.c_id,
        url_code: course.c_url_code || String(course.c_id),
        name: getLocalized(course, "c_name", locale) || "",
        uni_name: uni?.u_name || "",
        uni_logo: uni?.u_logo
          ? `${CDN}/images/university/logo/${uni.u_logo}`
          : "",
        duration: programme?.text("duration") || (course.c_duration > 0 ? formatDuration(course.c_duration) : "—"),
        intake: programme && !course.c_intake ? "—" : formatIntake(course.c_intake || ""),
        campus: programme?.text("variant") || programme?.text("campus") || "",
        fee_basis: quote.basis,
        fee_year: quote.year,
        fee_label: programme ? quote.label : undefined,
        fee_items: extras,
        ttl_fees: quote.value,
        deals: programme ? formatMoney(programme.amount("conditionalNet")) : "0",
        scholarship: scholarshipDiscount > 0 ? `-${formatMoney(scholarshipDiscount)}` : "—",
        ttl_amt: grossTotal > 0 ? formatMoney(netTotal) : quote.value,
        ttl_original: scholarshipDiscount > 0 && grossTotal > 0 ? formatMoney(grossTotal) : "",
      };
    });

    return NextResponse.json({ status: true, list, page, limit, hasMore });
  } catch (e) {
    console.error("Courses API error:", e);
    return NextResponse.json({ status: false, list: [], hasMore: false }, { status: 500 });
  }
}
