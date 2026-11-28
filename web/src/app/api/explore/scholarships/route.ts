import { NextRequest, NextResponse } from "next/server";
import { createPublicClient } from "@/lib/supabase/server";
import { CDN } from "@/lib/cdn";
import { getLocale } from "@/lib/i18n/locale";
import { getLocalized, parseCmsI18n } from "@/lib/i18n/cms";
function displayScholarshipName(title: string) {
  return title
    .replace(/\.(pdf|docx?)$/i, "")
    .replace(/_+/g, " ")
    .replace(/\s*page\s*\(\d+\)/gi, "")
    .replace(/\s*\(\d+\)\s*$/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function plainEligibilityText(html: string | null | undefined) {
  return String(html || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#39;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\bPart\s+\d+\b/gi, " ")
    .replace(/[^\S\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function formatWaiverAmount(value: number) {
  const rounded = Math.round(value);
  return `RM${rounded.toLocaleString("en-MY", {
    maximumFractionDigits: 0,
  })}`;
}

function formatWaiverDiscount(pct: number, amt: number) {
  return [
    pct > 0 ? `${pct}%` : "",
    amt > 0 ? formatWaiverAmount(amt) : "",
  ].filter(Boolean).join(" or ");
}

const PAGE_SIZE = 6;

export async function GET(req: NextRequest) {
  const supabase = createPublicClient();
  const locale = await getLocale();
  const { searchParams } = new URL(req.url);

  const search = searchParams.get("search") || "";
  const sort = searchParams.get("sort") || "1";
  const page = Math.max(1, Number(searchParams.get("page") || 1) || 1);
  const limit = Math.min(24, Math.max(1, Number(searchParams.get("limit") || PAGE_SIZE) || PAGE_SIZE));
  const studyField = searchParams.getAll("study_field[]");
  const level = searchParams.getAll("level[]");
  const country = searchParams.getAll("country[]").map(Number).filter((id) => id > 0);
  const state = searchParams.getAll("state[]").map(Number).filter((id) => id > 0);
  const offset = (page - 1) * limit;

  try {
    // Only active scholarships are public.
    let query = supabase
      .from("scholarships")
      .select(
        "s_id,s_url_code,s_title,s_study_field,s_requirement,s_details,s_has_interview,s_is_corporate,s_c_name,s_c_logo,s_uni_id,s_level_id,s_status,i18n",
      )
      .eq("s_status", 1);

    if (search) query = query.ilike("s_title", `%${search}%`);

    if (sort === "2") {
      query = query.order("s_id", { ascending: true });
    } else {
      query = query.order("s_id", { ascending: false });
    }

    const { data, error } = await query;
    if (error) {
      console.error("Scholarships query error:", error);
      return NextResponse.json({ status: false, list: [], page, limit, hasMore: false, msg: error.message });
    }

    const uniIds = [
      ...new Set(
        (data || [])
          .filter((s) => !s.s_is_corporate && s.s_uni_id)
          .map((s) => s.s_uni_id),
      ),
    ];
    const uniMap: Record<number, { u_name: string; u_logo: string | null; u_country: number; u_state: number }> =
      {};
    if (uniIds.length) {
      const { data: unis } = await supabase
        .from("universities")
        .select("u_id,u_name,u_logo,u_country,u_state,ch:i18n->ch,bm:i18n->bm")
        .eq("u_status", 1)
        .in("u_id", uniIds);
      for (const u of unis || []) {
        uniMap[u.u_id] = {
          u_name: getLocalized({ ...u, i18n: parseCmsI18n(u) }, "u_name", locale),
          u_logo: u.u_logo,
          u_country: Number(u.u_country) || 0,
          u_state: Number(u.u_state) || 0,
        };
      }
    }

    // Study fields are stored as sub_cats IDs — resolve them to localized
    // names so card data never shows raw IDs. Unknown IDs are dropped.
    const { data: subCats } = await supabase
      .from("sub_cats")
      .select("sc_id,sc_name,i18n")
        .eq("sc_status", 1);
    const fieldMap: Record<number, string> = {};
    for (const c of subCats || []) {
      fieldMap[c.sc_id] = getLocalized(c, "sc_name", locale);
    }

    // Keep percentage and capped amount separate. A scholarship can have both
    // (for example, a percentage award with a maximum MYR cap).
    const schIds = [...new Set((data || []).map((s) => s.s_id))];
    const discountMap: Record<number, string> = {};
    if (schIds.length) {
      const { data: discounts } = await supabase
        .from("scholarship_discount")
        .select("sd_s_id,sd_percentage,sd_amt,sd_is_amt")
        .in("sd_s_id", schIds)
        .eq("sd_status", 1);
      const tiers: Record<number, { pct: number; amt: number }> = {};
      for (const d of discounts || []) {
        const e = (tiers[d.sd_s_id] ??= { pct: 0, amt: 0 });
        if (Number(d.sd_is_amt)) e.amt = Math.max(e.amt, Number(d.sd_amt) || 0);
        else e.pct = Math.max(e.pct, Number(d.sd_percentage) || 0);
        // Older rows may store both fields without sd_is_amt set.
        if (d.sd_is_amt == null) {
          e.pct = Math.max(e.pct, Number(d.sd_percentage) || 0);
          e.amt = Math.max(e.amt, Number(d.sd_amt) || 0);
        }
      }
      for (const [id, e] of Object.entries(tiers)) {
        discountMap[Number(id)] = formatWaiverDiscount(e.pct, e.amt);
      }
    }

    let list = (data || []).filter((s) => s.s_is_corporate || Boolean(uniMap[s.s_uni_id])).map((s) => {
      const uni = uniMap[s.s_uni_id];
      const corpName = getLocalized(s, "s_c_name", locale);
      const uniName =
        s.s_is_corporate === 0 ? uni?.u_name || "" : corpName || "";
      const rawLogo =
        s.s_is_corporate === 0
          ? uni?.u_logo
            ? `${CDN}/images/university/logo/${uni.u_logo}`
            : ""
          : s.s_c_logo
            ? `${CDN}/images/scholarships/${s.s_c_logo}`
            : "";

      // Resolve to names, drop unknown IDs, and dedupe repeated names
      // (the old project's sub_cats data contains duplicates).
      const applicable = s.s_study_field
        ? [
            ...new Set(
              s.s_study_field
                .split(",")
                .map((f: string) => fieldMap[Number(f.trim())])
                .filter(Boolean),
            ),
          ].join(", ")
        : "";
      const catalogue =
        s.i18n && typeof s.i18n === "object" && !Array.isArray(s.i18n)
          ? (s.i18n as { catalogue?: { allFields?: boolean } }).catalogue
          : undefined;
      const markedAllFields = Boolean(catalogue?.allFields);

      const eligibility = plainEligibilityText(s.s_details);

      return {
        id: s.s_id,
        url_code: s.s_url_code || String(s.s_id),
        url: s.s_url_code || String(s.s_id),
        name: displayScholarshipName(getLocalized(s, "s_title", locale) || ""),
        uni_name: uniName,
        uni_logo: rawLogo,
        applicable: applicable || (markedAllFields ? "All fields" : "—"),
        has_all_cat: markedAllFields && !applicable,
        has_interview: s.s_has_interview === 1 ? "Yes" : "No",
        requirement: eligibility,
        max_discount: discountMap[s.s_id] || "",
        s_study_field: s.s_study_field || "",
        s_level: s.s_level_id || "",
        s_uni_id: s.s_uni_id || 0,
      };
    });

    if (country.length || state.length) {
      list = list.filter((s) => {
        const uni = uniMap[s.s_uni_id];
        // Location filters apply to university-linked awards only.
        if (!uni) return false;
        if (country.length && !country.includes(uni.u_country)) return false;
        if (state.length && !state.includes(uni.u_state)) return false;
        return true;
      });
    }

    if (studyField.length > 0) {
      list = list.filter((s) =>
        studyField.some((f) =>
          (s.s_study_field || "")
            .split(",")
            .map((x: string) => x.trim())
            .includes(f),
        ),
      );
    }

    if (level.length > 0) {
      list = list.filter((s) =>
        level.some((l) =>
          (s.s_level || "")
            .split(",")
            .map((x: string) => x.trim())
            .includes(l),
        ),
      );
    }

    // Drop awards with no published amount or percentage (never show RM0).
    list = list.filter((s) => Boolean(s.max_discount));

    const clean = list.map(({ s_study_field, s_level, s_uni_id: _uniId, ...rest }) => rest);
    const pageList = clean.slice(offset, offset + limit);
    const hasMore = offset + limit < clean.length;

    return NextResponse.json({ status: true, list: pageList, page, limit, hasMore });
  } catch (e) {
    console.error("Scholarships API error:", e);
    return NextResponse.json({ status: false, list: [], page, limit, hasMore: false }, { status: 500 });
  }
}
