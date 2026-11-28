/** Match Pathway360 personality picks to character cards. */

export type CharacterVote = {
  characterId: number;
  count: number;
};

export type RankedCharacterMatch = {
  characterId: number;
  count: number;
  percentage: number;
  rank: number;
};

export function parseCharacterIdsFromPersonality(csv: string | null | undefined): number[] {
  if (!csv) return [];
  const ids: number[] = [];
  for (const part of csv.split(",")) {
    const id = Number.parseInt(part.trim(), 10);
    if (Number.isFinite(id) && id > 0) ids.push(id);
  }
  return ids;
}

function addVotes(
  counts: Map<number, number>,
  personalityIds: number[],
  personalityCharacterMap: Map<number, string>,
  weight: number,
) {
  for (const pid of personalityIds) {
    const csv = personalityCharacterMap.get(pid);
    for (const charId of parseCharacterIdsFromPersonality(csv)) {
      counts.set(charId, (counts.get(charId) ?? 0) + weight);
    }
  }
}

/** Flat tally used when describe / interest are already merged. */
export function tallyCharacterVotes(
  personalityIds: number[],
  personalityCharacterMap: Map<number, string>,
): CharacterVote[] {
  const counts = new Map<number, number>();
  addVotes(counts, personalityIds, personalityCharacterMap, 1);
  return [...counts.entries()]
    .map(([characterId, count]) => ({ characterId, count }))
    .sort((a, b) => b.count - a.count || a.characterId - b.characterId);
}

/**
 * Interest answers map more directly to study fields / character cards than
 * "describe yourself", so they carry more weight when both are available.
 */
export function tallyWeightedCharacterVotes(
  describeIds: number[],
  interestIds: number[],
  personalityCharacterMap: Map<number, string>,
  weights: { describe: number; interest: number } = { describe: 1, interest: 2 },
): CharacterVote[] {
  const counts = new Map<number, number>();
  addVotes(counts, describeIds, personalityCharacterMap, weights.describe);
  addVotes(counts, interestIds, personalityCharacterMap, weights.interest);
  return [...counts.entries()]
    .map(([characterId, count]) => ({ characterId, count }))
    .sort((a, b) => b.count - a.count || a.characterId - b.characterId);
}

/**
 * Real match rate: each character's share of all weighted personality votes.
 * Pass `allVotes` (full tally) so top cards stay proportional to the whole quiz,
 * not renormalised only among the cards shown.
 */
export function matchPercentagesForVotes(
  votes: CharacterVote[],
  allVotes?: CharacterVote[],
): number[] {
  if (votes.length === 0) return [];
  const pool = allVotes && allVotes.length > 0 ? allVotes : votes;
  const total = pool.reduce((sum, vote) => sum + Math.max(0, vote.count), 0);
  if (!(total > 0)) return votes.map(() => 0);
  return votes.map((vote) => Math.round((Math.max(0, vote.count) / total) * 1000) / 10);
}

export function rankTopCharacterMatches(
  personalityIds: number[],
  personalityCharacterMap: Map<number, string>,
  limit = 3,
): RankedCharacterMatch[] {
  const allVotes = tallyCharacterVotes(personalityIds, personalityCharacterMap);
  const votes = allVotes.slice(0, limit);
  const percentages = matchPercentagesForVotes(votes, allVotes);
  return votes.map((vote, i) => ({
    characterId: vote.characterId,
    count: vote.count,
    percentage: percentages[i] ?? 0,
    rank: i + 1,
  }));
}

/**
 * Pick the strongest active characters, preferring ones that still have priced
 * courses so Pathway360 does not unlock empty cards when alternatives exist.
 */
export function pickTopCharacterVotes(
  allVotes: CharacterVote[],
  activeIds: Set<number>,
  courseCounts: Map<number, number>,
  limit = 3,
): CharacterVote[] {
  const eligible = allVotes.filter((vote) => activeIds.has(vote.characterId));
  if (eligible.length === 0) return [];

  const withCourses = eligible.filter((vote) => (courseCounts.get(vote.characterId) ?? 0) > 0);
  const pool = withCourses.length >= Math.min(limit, eligible.length)
    ? withCourses
    : [
        ...withCourses,
        ...eligible.filter((vote) => (courseCounts.get(vote.characterId) ?? 0) <= 0),
      ];

  return pool
    .slice()
    .sort((a, b) =>
      b.count - a.count
      || (courseCounts.get(b.characterId) ?? 0) - (courseCounts.get(a.characterId) ?? 0)
      || a.characterId - b.characterId)
    .slice(0, limit);
}
