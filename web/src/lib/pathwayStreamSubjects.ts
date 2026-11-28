/** SPM-oriented elective names auto-selected from Pathway360 stream choice. */
export const PATHWAY_STREAM_SUBJECT_NAMES: Record<number, string[]> = {
  // Science stream
  1: ["fizik", "kimia", "biologi", "matematik tambahan"],
  // Sub-science stream
  3: ["sains", "matematik tambahan"],
  // Art stream
  2: ["ekonomi", "prinsip perakaunan", "perniagaan", "geografi"],
};

function normalizeSubjectName(name: string) {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

export function pathwayStreamSubjectNames(stream?: number | null) {
  if (stream == null) return [] as string[];
  return PATHWAY_STREAM_SUBJECT_NAMES[stream] || [];
}

export function pickSubjectsForStream<T extends { name: string }>(
  catalog: T[],
  stream?: number | null,
): T[] {
  const wanted = new Set(pathwayStreamSubjectNames(stream).map(normalizeSubjectName));
  if (!wanted.size) return [];
  return catalog.filter((item) => wanted.has(normalizeSubjectName(item.name)));
}
