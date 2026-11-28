/** Shared admin list search helpers (courses, universities, scholarships, etc.). */

export function parseListSearchQuery(
  value: string | string[] | undefined,
): string {
  const raw = Array.isArray(value) ? value[0] : value;
  return String(raw ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 120);
}

/** Escape a term for use inside a PostgREST `.or()` ilike pattern. */
function escapeOrPattern(term: string) {
  return term.replace(/\\/g, "\\\\").replace(/"/g, '""').replace(/,/g, "");
}

/** PostgREST `.or()` filter matching any of the given columns with ilike. */
export function ilikeOrFilter(columns: readonly string[], term: string): string | null {
  const t = parseListSearchQuery(term);
  if (!t || columns.length === 0) return null;
  const pattern = `"%${escapeOrPattern(t)}%"`;
  return columns.map((column) => `${column}.ilike.${pattern}`).join(",");
}

/**
 * Build an `.or()` filter that matches text columns and, when the query is numeric,
 * an exact id column (handy for jumping to a known record).
 */
export function listSearchOrFilter(
  columns: readonly string[],
  term: string,
  idColumn?: string,
): string | null {
  const t = parseListSearchQuery(term);
  if (!t) return null;
  const parts: string[] = [];
  const text = ilikeOrFilter(columns, t);
  if (text) parts.push(text);
  if (idColumn && /^\d{1,12}$/.test(t)) {
    parts.push(`${idColumn}.eq.${t}`);
  }
  return parts.length ? parts.join(",") : null;
}
