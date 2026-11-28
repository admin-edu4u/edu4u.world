export type StructureLocale = "en" | "ch" | "bm";
export type StructureText = { en: string; ch?: string; bm?: string };
export type CourseModule = {
  id: string;
  name: StructureText;
  code: string;
  credits: number | null;
  type: "core" | "elective" | "other";
};
export type CourseTerm = { id: string; title: StructureText; modules: CourseModule[] };
export type CourseYear = { id: string; title: StructureText; modules: CourseModule[]; terms: CourseTerm[] };
export type CourseStructure = { version: 1; enabled: boolean; years: CourseYear[] };

export const emptyCourseStructure = (): CourseStructure => ({ version: 1, enabled: false, years: [] });
export const structureText = (value: StructureText, locale: StructureLocale) => value[locale]?.trim() || value.en;
export const structureHasModules = (value: CourseStructure) =>
  value.years.some((year) => year.modules.length > 0 || year.terms.some((term) => term.modules.length > 0));

/** Strict allow-list parser shared by the server action and preview. No HTML is accepted. */
export function parseCourseStructure(input: unknown): CourseStructure {
  let count = 0;
  const ids = new Set<string>();
  const object = (value: unknown): Record<string, unknown> => {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid course structure.");
    return value as Record<string, unknown>;
  };
  const string = (value: unknown, label: string, max: number, required = false) => {
    if (typeof value !== "string" || value.length > max || (required && !value.trim())) {
      throw new Error(`${label} must ${required ? "not be blank and " : ""}be at most ${max} characters.`);
    }
    return value.trim();
  };
  const id = (value: unknown) => {
    const result = string(value, "Structure ID", 100, true);
    if (ids.has(result)) throw new Error("Course structure contains duplicate IDs.");
    ids.add(result);
    return result;
  };
  const text = (value: unknown, label: string): StructureText => {
    const raw = object(value);
    const result: StructureText = { en: string(raw.en, label, 300, true) };
    for (const locale of ["ch", "bm"] as const) {
      if (raw[locale] !== undefined) result[locale] = string(raw[locale], label, 300);
    }
    return result;
  };
  const array = (value: unknown, max: number): unknown[] => {
    if (!Array.isArray(value) || value.length > max) throw new Error(`Course structure list must contain at most ${max} entries.`);
    return value;
  };
  const modules = (value: unknown): CourseModule[] => array(value, 200).map((item) => {
    if (++count > 1000) throw new Error("A course can contain at most 1,000 subjects.");
    const row = object(item);
    if (!["core", "elective", "other"].includes(String(row.type))) throw new Error("Invalid subject type.");
    if (row.credits !== null && (typeof row.credits !== "number" || !Number.isFinite(row.credits) || row.credits < 0 || row.credits > 999)) {
      throw new Error("Credits must be between 0 and 999, or left blank.");
    }
    return { id: id(row.id), name: text(row.name, "Subject name"), code: string(row.code, "Subject code", 60), credits: row.credits as number | null, type: row.type as CourseModule["type"] };
  });
  const raw = object(input);
  if (raw.version !== 1 || typeof raw.enabled !== "boolean") throw new Error("Unsupported course structure format.");
  const years = array(raw.years, 30).map((item): CourseYear => {
    const year = object(item);
    return {
      id: id(year.id), title: text(year.title, "Year / stage title"), modules: modules(year.modules),
      terms: array(year.terms, 20).map((item): CourseTerm => {
        const term = object(item);
        return { id: id(term.id), title: text(term.title, "Semester / term title"), modules: modules(term.modules) };
      }),
    };
  });
  const result: CourseStructure = { version: 1, enabled: raw.enabled, years };
  if (result.enabled && !structureHasModules(result)) throw new Error("Add at least one subject before showing the course structure.");
  // Empty labelled containers are useful while drafting, but must not appear on a published structure.
  if (result.enabled && years.some((year) => !year.modules.length && !year.terms.some((term) => term.modules.length))) {
    throw new Error("Each published year / stage must contain at least one subject.");
  }
  if (result.enabled && years.some((year) => year.terms.some((term) => !term.modules.length))) {
    throw new Error("Each published semester / term must contain at least one subject.");
  }
  return result;
}

/** Invalid or absent imported metadata leaves the legacy curriculum available. */
export function readCourseStructure(i18n: unknown): CourseStructure {
  try {
    if (!i18n || typeof i18n !== "object" || !("course_structure" in i18n)) return emptyCourseStructure();
    return parseCourseStructure((i18n as Record<string, unknown>).course_structure);
  } catch {
    return emptyCourseStructure();
  }
}

/** Cloning a group always regenerates every descendant ID. */
export function duplicateStructureNode<T extends CourseYear | CourseTerm | CourseModule>(node: T): T {
  const copy = JSON.parse(JSON.stringify(node)) as T;
  const renew = (item: CourseYear | CourseTerm | CourseModule) => {
    item.id = crypto.randomUUID();
    if ("modules" in item) item.modules.forEach(renew);
    if ("terms" in item) item.terms.forEach(renew);
  };
  renew(copy);
  return copy;
}

export function moveStructureItem<T>(items: T[], index: number, offset: -1 | 1): T[] {
  const next = [...items];
  const target = index + offset;
  if (target < 0 || target >= items.length) return next;
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}
