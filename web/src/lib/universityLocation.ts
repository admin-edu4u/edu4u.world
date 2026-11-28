/** Shared country labels for university location display. */
export const UNIVERSITY_COUNTRY_NAMES: Record<number, string> = {
  129: "Malaysia",
  192: "Singapore",
  13: "Australia",
  826: "United Kingdom",
  840: "United States",
};

export const UNIVERSITY_COUNTRY_KEYS: Record<number, string> = {
  129: "malaysia",
  192: "singapore",
  13: "australia",
  826: "unitedKingdom",
  840: "unitedStates",
};

export function universityCountryName(
  countryId: number | null | undefined,
  t?: (key: string) => string,
) {
  if (!countryId) return "";
  const key = UNIVERSITY_COUNTRY_KEYS[countryId];
  if (key && t) return t(key);
  return UNIVERSITY_COUNTRY_NAMES[countryId] || "";
}

/** Prefer "State, Country"; fall back to whichever part exists. */
export function formatUniversityLocation(stateName?: string | null, countryName?: string | null) {
  const state = String(stateName || "").trim();
  const country = String(countryName || "").trim();
  if (state && country) return `${state}, ${country}`;
  return state || country || "";
}
