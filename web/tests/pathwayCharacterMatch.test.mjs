import assert from "node:assert/strict";
import { test } from "node:test";
import {
  matchPercentagesForVotes,
  pickTopCharacterVotes,
  tallyWeightedCharacterVotes,
} from "../src/lib/pathwayCharacterMatch.ts";

test("weights interest personalities above describe picks", () => {
  const map = new Map([
    [1, "10"],
    [2, "20"],
    [3, "20"],
  ]);
  const votes = tallyWeightedCharacterVotes([1], [2, 3], map);
  assert.deepEqual(
    votes.map((vote) => [vote.characterId, vote.count]),
    [
      [20, 4],
      [10, 1],
    ],
  );
});

test("prefers characters with priced courses when vote strength ties", () => {
  const votes = [
    { characterId: 1, count: 4 },
    { characterId: 2, count: 4 },
    { characterId: 3, count: 3 },
  ];
  const picked = pickTopCharacterVotes(
    votes,
    new Set([1, 2, 3]),
    new Map([
      [1, 0],
      [2, 12],
      [3, 8],
    ]),
    2,
  );
  assert.deepEqual(
    picked.map((vote) => vote.characterId),
    [2, 3],
  );
});

test("match percentages are real vote shares of the full tally", () => {
  const allVotes = [
    { characterId: 1, count: 6 },
    { characterId: 2, count: 3 },
    { characterId: 3, count: 1 },
  ];
  const top = allVotes.slice(0, 2);
  assert.deepEqual(matchPercentagesForVotes(top, allVotes), [60, 30]);
});

test("match percentages sum to 100 when every voted character is shown", () => {
  const votes = [
    { characterId: 1, count: 5 },
    { characterId: 2, count: 3 },
    { characterId: 3, count: 2 },
  ];
  const percentages = matchPercentagesForVotes(votes, votes);
  assert.deepEqual(percentages, [50, 30, 20]);
  assert.equal(percentages.reduce((sum, value) => sum + value, 0), 100);
});
