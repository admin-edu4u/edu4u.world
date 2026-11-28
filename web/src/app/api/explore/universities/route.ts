import { NextRequest, NextResponse } from "next/server";
import { createPublicClient } from "@/lib/supabase/server";
import { CDN } from "@/lib/cdn";
import { getLocale } from "@/lib/i18n/locale";
import { getLocalized, parseCmsI18n } from "@/lib/i18n/cms";
import { readCataloguePages } from "@/lib/programmeCatalogue";
import { formatUniversityLocation, universityCountryName } from "@/lib/universityLocation";
import { getDictionary, translate } from "@/lib/i18n/dictionaries";

const PAGE_SIZE = 6;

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
  const country = searchParams.getAll("country[]");
  const state = searchParams.getAll("state[]");
  const studyField = searchParams.getAll("study_field[]").map(Number).filter((id) => id > 0);
  const level = searchParams.getAll("level[]").map(Number).filter((id) => id > 0);
  const offset = (page - 1) * limit;

  try {
    // Fetch states for name lookup
    const { data: statesData } = await supabase
      .from("states")
      .select("state_id,state_name")
        .eq("state_status", 1);
    const statesMap: Record<number, string> = {};
    (statesData || []).forEach((s: { state_id: number; state_name: string }) => {
      statesMap[s.state_id] = s.state_name;
    });

    let matchedUniIds: number[] | null = null;
    if (studyField.length || level.length) {
      const courseRows = await readCataloguePages<{ c_uni: number }>((start, end) => {
        let courseQuery = supabase.from("courses").select("c_uni").eq("c_status", 1);
        if (studyField.length) courseQuery = courseQuery.in("c_main_cat", studyField);
        if (level.length) courseQuery = courseQuery.in("c_level", level);
        return courseQuery.order("c_id").range(start, end);
      });
      matchedUniIds = [...new Set(courseRows.map((row) => row.c_uni))];
      if (!matchedUniIds.length) {
        return NextResponse.json({ status: true, list: [], page, limit, hasMore: false });
      }
    }

    let query = supabase
      .from("universities")
      .select(
        "u_id,u_url_code,u_name,u_logo,u_country,u_state,u_has_branch,u_ranking,u_has_rank,ch:i18n->ch,bm:i18n->bm"
      )
      .eq("u_status", 1);

    if (search) query = query.ilike("u_name", `%${search}%`);
    if (country.length) query = query.in("u_country", country.map(Number));
    if (state.length) query = query.in("u_state", state.map(Number));
    if (matchedUniIds) query = query.in("u_id", matchedUniIds);

    query = query
      .order("u_name", { ascending: sort !== "2" })
      .range(offset, offset + limit);

    const { data, error } = await query;
    if (error) {
      console.error("Universities query error:", error);
      return NextResponse.json({ status: false, list: [], page, limit, hasMore: false });
    }

    const rows = data || [];
    const hasMore = rows.length > limit;
    const pageRows = rows.slice(0, limit);
    const uniIds = pageRows.map((u) => u.u_id);
    const courseCounts: Record<number, number> = {};
    const scholarshipCounts: Record<number, number> = {};

    if (uniIds.length) {
      const [courses, { data: scholarships, error: scholarshipsError }] = await Promise.all([
        readCataloguePages((start, end) => supabase.from("courses").select("c_uni")
          .eq("c_status", 1).in("c_uni", uniIds).order("c_id").range(start, end)),
        supabase.from("scholarships").select("s_uni_id,s_status").eq("s_status", 1).in("s_uni_id", uniIds),
      ]);
      if (scholarshipsError) throw scholarshipsError;
      for (const c of courses) {
        courseCounts[c.c_uni] = (courseCounts[c.c_uni] || 0) + 1;
      }
      for (const s of scholarships || []) {
        // Only public scholarships contribute to the count.
        if (s.s_status === 1) {
          scholarshipCounts[s.s_uni_id] =
            (scholarshipCounts[s.s_uni_id] || 0) + 1;
        }
      }
    }

    const list = pageRows.map((u) => {
      const stateName = u.u_state ? statesMap[u.u_state] || "" : "";
      const countryName = universityCountryName(u.u_country, t);

      return {
        id: u.u_id,
        url: u.u_url_code || String(u.u_id),
        name: getLocalized({ ...u, i18n: parseCmsI18n(u) }, "u_name", locale) || "",
        img: u.u_logo ? `${CDN}/images/university/logo/${u.u_logo}` : "",
        has_branch: u.u_has_branch === 1,
        ttl_branch: 0,
        ttl_course: courseCounts[u.u_id] || 0,
        ttl_scholarship: scholarshipCounts[u.u_id] || 0,
        state: stateName,
        country: countryName,
        location: formatUniversityLocation(stateName, countryName),
      };
    });

    return NextResponse.json({ status: true, list, page, limit, hasMore });
  } catch (e) {
    console.error("Universities API error:", e);
    return NextResponse.json({ status: false, list: [], page, limit, hasMore: false }, { status: 500 });
  }
}
