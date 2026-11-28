import { NextResponse } from "next/server";
import { createPublicClient } from "@/lib/supabase/server";
import { mediaUrl } from "@/lib/admin/media";
import { getLocale } from "@/lib/i18n/locale";
import { pickLocalizedFields } from "@/lib/i18n/cms";
import { CMS_I18N_FIELDS } from "@/lib/admin/cmsFields";
import {
  matchPercentagesForVotes,
  pickTopCharacterVotes,
  tallyWeightedCharacterVotes,
} from "@/lib/pathwayCharacterMatch";

type Body = {
  describe?: number[];
  interest?: number[];
  gender?: number;
};

function isIdArray(value: unknown): value is number[] {
  return Array.isArray(value) && value.every((x) => typeof x === "number" && Number.isFinite(x));
}

function isActivePersonality(status: unknown): boolean {
  return String(status) === "1";
}

async function countCoursesForCharacters(
  supabase: ReturnType<typeof createPublicClient>,
  characterIds: number[],
) {
  const counts = new Map<number, { courseCount: number; universityCount: number }>();
  for (const id of characterIds) counts.set(id, { courseCount: 0, universityCount: 0 });
  if (!characterIds.length) return counts;

  const { data: subCats } = await supabase
    .from("sub_cats")
    .select("sc_id, sc_character")
    .eq("sc_status", 1);

  const wanted = new Set(characterIds);
  const subCatToCharacters = new Map<number, number[]>();
  for (const row of subCats ?? []) {
    const raw = row.sc_character;
    if (raw == null || raw === "") continue;
    const characterId = Number(raw);
    if (!Number.isFinite(characterId) || !wanted.has(characterId)) continue;
    const list = subCatToCharacters.get(row.sc_id) || [];
    list.push(characterId);
    subCatToCharacters.set(row.sc_id, list);
  }

  const subCatIds = [...subCatToCharacters.keys()];
  if (!subCatIds.length) return counts;

  const { data: courses } = await supabase
    .from("courses")
    .select("c_id, c_uni, c_sub_cat, c_amount")
    .eq("c_status", 1)
    .gt("c_amount", 0)
    .in("c_sub_cat", subCatIds);

  const courseSets = new Map<number, Set<number>>();
  const uniSets = new Map<number, Set<number>>();
  for (const id of characterIds) {
    courseSets.set(id, new Set());
    uniSets.set(id, new Set());
  }

  for (const course of courses ?? []) {
    const linked = subCatToCharacters.get(course.c_sub_cat) || [];
    for (const characterId of linked) {
      courseSets.get(characterId)?.add(course.c_id);
      if (typeof course.c_uni === "number" && course.c_uni > 0) {
        uniSets.get(characterId)?.add(course.c_uni);
      }
    }
  }

  for (const id of characterIds) {
    counts.set(id, {
      courseCount: courseSets.get(id)?.size ?? 0,
      universityCount: uniSets.get(id)?.size ?? 0,
    });
  }
  return counts;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Body;
    const describe = isIdArray(body.describe) ? body.describe : [];
    const interest = isIdArray(body.interest) ? body.interest : [];
    const personalityIds = [...new Set([...describe, ...interest])];

    if (personalityIds.length === 0) {
      return NextResponse.json({ status: false, msg: "No personality selections" }, { status: 400 });
    }

    const supabase = createPublicClient();
    const locale = await getLocale();

    const { data: personalities, error: pErr } = await supabase
      .from("personalities")
      .select("p_id, p_character, p_status")
      .in("p_id", personalityIds);

    if (pErr) {
      return NextResponse.json({ status: false, msg: pErr.message }, { status: 500 });
    }

    const personalityMap = new Map<number, string>();
    for (const row of personalities ?? []) {
      if (!isActivePersonality(row.p_status)) continue;
      personalityMap.set(row.p_id, row.p_character ?? "");
    }

    const allVotes = tallyWeightedCharacterVotes(describe, interest, personalityMap);
    if (allVotes.length === 0) {
      return NextResponse.json({ status: true, cards: [] });
    }

    const { data: activeCharacters, error: acErr } = await supabase
      .from("characters")
      .select("c_id, c_name, c_major, c_aver_salary, c_desc, c_img_male, c_img_female, i18n")
      .eq("c_status", 1);

    if (acErr) {
      return NextResponse.json({ status: false, msg: acErr.message }, { status: 500 });
    }

    const activeIds = new Set((activeCharacters ?? []).map((c) => c.c_id));
    const candidateIds = allVotes
      .filter((vote) => activeIds.has(vote.characterId))
      .slice(0, 12)
      .map((vote) => vote.characterId);

    const courseCounts = await countCoursesForCharacters(supabase, candidateIds);
    const courseCountMap = new Map(
      [...courseCounts.entries()].map(([id, value]) => [id, value.courseCount] as const),
    );
    const topVotes = pickTopCharacterVotes(allVotes, activeIds, courseCountMap, 3);
    // Percentages use the full vote tally so rates reflect the real quiz mix.
    const percentages = matchPercentagesForVotes(topVotes, allVotes);
    const ranked = topVotes.map((vote, i) => ({
      characterId: vote.characterId,
      count: vote.count,
      percentage: percentages[i] ?? 0,
      rank: i + 1,
    }));

    if (ranked.length === 0) {
      return NextResponse.json({ status: true, cards: [] });
    }

    const byId = new Map(
      (activeCharacters ?? []).map((raw) => {
        const c = pickLocalizedFields(raw, CMS_I18N_FIELDS.character, locale);
        return [c.c_id, c] as const;
      }),
    );

    const gender = body.gender === 2 ? 2 : 1;
    const cards = [];

    for (const match of ranked) {
      const c = byId.get(match.characterId);
      if (!c) continue;
      const img = gender === 2 ? c.c_img_female : c.c_img_male;
      const counts = courseCounts.get(match.characterId) || { courseCount: 0, universityCount: 0 };
      cards.push({
        id: c.c_id,
        name: c.c_name,
        major: c.c_major ?? "",
        avg_salary: c.c_aver_salary,
        desc: c.c_desc,
        avatar: img ? mediaUrl("characters", img) : "",
        percentage: match.percentage,
        rank: match.rank,
        courseCount: counts.courseCount,
        universityCount: counts.universityCount,
      });
    }

    return NextResponse.json({ status: true, cards });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Match failed";
    return NextResponse.json({ status: false, msg }, { status: 500 });
  }
}
