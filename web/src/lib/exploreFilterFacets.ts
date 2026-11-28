import type { SupabaseClient } from "@supabase/supabase-js";
import { readCataloguePages } from "@/lib/programmeCatalogue";

export type ExploreFilterFacets = {
  countries: number[];
  states: number[];
  studyFields: number[];
  levels: number[];
  durations: number[];
  months: number[];
  fees: number[];
  scholarships: number[];
};

const EMPTY: ExploreFilterFacets = {
  countries: [],
  states: [],
  studyFields: [],
  levels: [],
  durations: [],
  months: [],
  fees: [],
  scholarships: [],
};

function uniqueSorted(values: Iterable<number>) {
  return [...new Set(values)].filter((value) => Number.isFinite(value) && value > 0).sort((a, b) => a - b);
}

function parseCsvIds(value: string | null | undefined) {
  if (!value) return [] as number[];
  return value.split(",").map((part) => Number(part.trim())).filter((id) => Number.isFinite(id) && id > 0);
}

function feeBucket(amount: number) {
  if (!(amount > 0)) return 0;
  if (amount <= 20000) return 1;
  if (amount <= 40000) return 2;
  if (amount <= 60000) return 3;
  if (amount <= 80000) return 4;
  if (amount <= 100000) return 5;
  return 6;
}

function durationYears(months: number) {
  if (!(months > 0)) return 0;
  return Math.min(5, Math.max(1, Math.round(months / 12)));
}

export async function getExploreFilterFacets(
  supabase: SupabaseClient,
  type: "university" | "course" | "scholarship",
): Promise<ExploreFilterFacets> {
  if (type === "university") {
    const [{ data: unis }, courses] = await Promise.all([
      supabase.from("universities").select("u_id,u_country,u_state").eq("u_status", 1),
      readCataloguePages<{ c_uni: number; c_main_cat: number | null; c_level: number | null }>((start, end) =>
        supabase.from("courses").select("c_uni,c_main_cat,c_level").eq("c_status", 1).order("c_id").range(start, end),
      ),
    ]);
    const activeUniIds = new Set((unis || []).map((uni) => uni.u_id));
    const uniCourses = courses.filter((course) => activeUniIds.has(course.c_uni));
    return {
      ...EMPTY,
      countries: uniqueSorted((unis || []).map((uni) => Number(uni.u_country))),
      states: uniqueSorted((unis || []).map((uni) => Number(uni.u_state))),
      studyFields: uniqueSorted(uniCourses.map((course) => Number(course.c_main_cat))),
      levels: uniqueSorted(uniCourses.map((course) => Number(course.c_level))),
      // Scholarship range filters are not backed by live buckets yet.
      scholarships: [],
    };
  }

  if (type === "course") {
    const [courses, { data: unis }] = await Promise.all([
      readCataloguePages<{
        c_uni: number;
        c_main_cat: number | null;
        c_level: number | null;
        c_duration: number | null;
        c_amount: number | null;
        c_intake: string | null;
      }>((start, end) =>
        supabase
          .from("courses")
          .select("c_uni,c_main_cat,c_level,c_duration,c_amount,c_intake")
          .eq("c_status", 1)
          .order("c_id")
          .range(start, end),
      ),
      supabase.from("universities").select("u_id,u_country,u_state").eq("u_status", 1),
    ]);
    const uniById = new Map((unis || []).map((uni) => [uni.u_id, uni]));
    const countries: number[] = [];
    const states: number[] = [];
    const months: number[] = [];
    for (const course of courses) {
      const uni = uniById.get(course.c_uni);
      if (uni) {
        countries.push(Number(uni.u_country));
        states.push(Number(uni.u_state));
      }
      months.push(...parseCsvIds(course.c_intake));
    }
    return {
      ...EMPTY,
      countries: uniqueSorted(countries),
      states: uniqueSorted(states),
      studyFields: uniqueSorted(courses.map((course) => Number(course.c_main_cat))),
      levels: uniqueSorted(courses.map((course) => Number(course.c_level))),
      durations: uniqueSorted(courses.map((course) => durationYears(Number(course.c_duration) || 0))),
      months: uniqueSorted(months),
      fees: uniqueSorted(courses.map((course) => feeBucket(Number(course.c_amount) || 0))),
      // Scholarship presence filter is not applied by the courses API yet.
      scholarships: [],
    };
  }

  const [{ data: scholarships }, { data: unis }] = await Promise.all([
    supabase.from("scholarships").select("s_study_field,s_level_id,s_uni_id,s_is_corporate").eq("s_status", 1),
    supabase.from("universities").select("u_id,u_country,u_state").eq("u_status", 1),
  ]);
  const uniById = new Map((unis || []).map((uni) => [uni.u_id, uni]));
  const countries: number[] = [];
  const states: number[] = [];
  const studyFields: number[] = [];
  const levels: number[] = [];
  for (const scholarship of scholarships || []) {
    studyFields.push(...parseCsvIds(scholarship.s_study_field));
    levels.push(...parseCsvIds(scholarship.s_level_id));
    if (!scholarship.s_is_corporate && scholarship.s_uni_id) {
      const uni = uniById.get(scholarship.s_uni_id);
      if (uni) {
        countries.push(Number(uni.u_country));
        states.push(Number(uni.u_state));
      }
    }
  }
  return {
    ...EMPTY,
    countries: uniqueSorted(countries),
    states: uniqueSorted(states),
    studyFields: uniqueSorted(studyFields),
    levels: uniqueSorted(levels),
  };
}

export function keepFacetOptions<T extends { value: string }>(
  options: T[],
  allowed: number[] | undefined,
) {
  if (!allowed) return options;
  if (!allowed.length) return [];
  const set = new Set(allowed.map(String));
  return options.filter((option) => set.has(String(option.value)));
}
