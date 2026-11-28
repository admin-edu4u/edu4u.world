"use client";

import { useState } from "react";
import { CourseStructure } from "@/components/CourseStructure";
import {
  duplicateStructureNode, emptyCourseStructure, moveStructureItem, parseCourseStructure,
  type CourseModule, type CourseStructure as Structure, type CourseTerm, type CourseYear,
  type StructureLocale, type StructureText,
} from "@/lib/courseStructure";

const languages: { value: StructureLocale; label: string }[] = [{ value: "en", label: "English" }, { value: "ch", label: "中文" }, { value: "bm", label: "Bahasa Melayu" }];
const newModule = (name = ""): CourseModule => ({ id: crypto.randomUUID(), name: { en: name }, code: "", credits: null, type: "core" });
const newTerm = (index: number): CourseTerm => ({ id: crypto.randomUUID(), title: { en: `Semester ${index + 1}` }, modules: [] });
const newYear = (index: number): CourseYear => ({ id: crypto.randomUUID(), title: { en: `Year ${index + 1}` }, terms: [], modules: [] });

function RowActions({ label, index, count, onMove, onDuplicate, onDelete }: {
  label: string; index: number; count: number;
  onMove: (offset: -1 | 1) => void; onDuplicate: () => void; onDelete: () => void;
}) {
  return <div className="structure-row-actions">
    <button type="button" aria-label={`Move ${label} up`} disabled={index === 0} onClick={() => onMove(-1)}>↑</button>
    <button type="button" aria-label={`Move ${label} down`} disabled={index === count - 1} onClick={() => onMove(1)}>↓</button>
    <button type="button" aria-label={`Duplicate ${label}`} onClick={onDuplicate}>Duplicate</button>
    <button type="button" aria-label={`Delete ${label}`} onClick={onDelete}>Delete</button>
  </div>;
}

function LocalizedInput({ title, value, locale, onChange }: { title: string; value: StructureText; locale: StructureLocale; onChange: (value: StructureText) => void }) {
  return <label className="structure-text-field"><span>{title}</span>
    <input className="form-control" value={value[locale] || ""} maxLength={300}
      placeholder={locale === "en" ? title : value.en || "English fallback"}
      onChange={(event) => onChange({ ...value, [locale]: event.target.value })} />
  </label>;
}

function ModulesEditor({ modules, locale, onChange }: { modules: CourseModule[]; locale: StructureLocale; onChange: (modules: CourseModule[]) => void }) {
  const [pasteOpen, setPasteOpen] = useState(false);
  const [bulk, setBulk] = useState("");
  const [error, setError] = useState("");
  const update = (index: number, values: Partial<CourseModule>) => onChange(modules.map((module, i) => i === index ? { ...module, ...values } : module));
  return <div className="structure-modules-editor">
    {modules.map((module, index) => <div className="structure-module-editor" key={module.id}>
      <div className="structure-module-fields">
        <LocalizedInput title="Subject name" value={module.name} locale={locale} onChange={(name) => update(index, { name })} />
        <label><span>Code <small>(optional)</small></span><input className="form-control" value={module.code} maxLength={60} onChange={(event) => update(index, { code: event.target.value })} /></label>
        <label><span>Credits <small>(optional)</small></span><input className="form-control" type="number" min={0} max={999} step="0.5" value={module.credits ?? ""} onChange={(event) => update(index, { credits: event.target.value === "" ? null : Number(event.target.value) })} /></label>
        <label><span>Type</span><select className="form-control" value={module.type} onChange={(event) => update(index, { type: event.target.value as CourseModule["type"] })}>
          <option value="core">Core</option><option value="elective">Elective</option><option value="other">Other</option>
        </select></label>
      </div>
      <RowActions label={module.name.en || "subject"} index={index} count={modules.length}
        onMove={(offset) => onChange(moveStructureItem(modules, index, offset))}
        onDuplicate={() => onChange([...modules.slice(0, index + 1), duplicateStructureNode(module), ...modules.slice(index + 1)])}
        onDelete={() => { if (!module.name.en || window.confirm(`Delete "${module.name.en}"?`)) onChange(modules.filter((_, i) => i !== index)); }} />
    </div>)}
    <div className="structure-toolbar">
      <button type="button" onClick={() => onChange([...modules, newModule()])}>+ Add subject</button>
      <button type="button" aria-expanded={pasteOpen} onClick={() => setPasteOpen(!pasteOpen)}>Paste subjects</button>
    </div>
    {pasteOpen && <div className="structure-bulk">
      <label><span>English subject names, one per line</span><textarea className="form-control" rows={4} value={bulk} maxLength={60000} onChange={(event) => setBulk(event.target.value)} /></label>
      {error && <p role="alert">{error}</p>}
      <button type="button" onClick={() => {
        const names = bulk.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
        if (!names.length || names.some((name) => name.length > 300) || names.length + modules.length > 200) {
          setError("Enter 1–200 subjects, each up to 300 characters, within the 200-subject limit for this group."); return;
        }
        onChange([...modules, ...names.map(newModule)]); setBulk(""); setError(""); setPasteOpen(false);
      }}>Add pasted subjects</button>
    </div>}
  </div>;
}

export function CourseStructureEditor({ initialValue }: { initialValue?: Structure }) {
  const [structure, setStructure] = useState<Structure>(initialValue || emptyCourseStructure);
  const [locale, setLocale] = useState<StructureLocale>("en");
  const [preview, setPreview] = useState<Structure | null>(null);
  const [error, setError] = useState("");
  const change = (edit: (draft: Structure) => void) => {
    setStructure((current) => {
      const draft = structuredClone(current); edit(draft); return draft;
    });
    setPreview(null); setError("");
  };
  return <div className="course-structure-editor">
    <input type="hidden" name="course_structure" value={JSON.stringify(structure)} />
    <div className="structure-editor-top">
      <label className="structure-publish"><input type="checkbox" checked={structure.enabled} onChange={(event) => change((draft) => { draft.enabled = event.target.checked; })} />
        Show this structure on the course page</label>
      <label>Editing language <select value={locale} onChange={(event) => setLocale(event.target.value as StructureLocale)}>
        {languages.map((language) => <option value={language.value} key={language.value}>{language.label}</option>)}
      </select></label>
    </div>
    <p className="structure-help">Save with the course. Leave the switch off to keep the existing curriculum visible. English names are required; missing translations use English.</p>
    {!structure.years.length && <div className="structure-empty">Start with a year or stage, then add subjects directly or group them into semesters.</div>}
    {structure.years.map((year, yearIndex) => <section className="structure-year-editor" key={year.id} aria-label={year.title.en}>
      <div className="structure-group-heading">
        <LocalizedInput title="Year / stage title" value={year.title} locale={locale} onChange={(title) => change((draft) => { draft.years[yearIndex].title = title; })} />
        <RowActions label={year.title.en} index={yearIndex} count={structure.years.length}
          onMove={(offset) => change((draft) => { draft.years = moveStructureItem(draft.years, yearIndex, offset); })}
          onDuplicate={() => change((draft) => { draft.years.splice(yearIndex + 1, 0, duplicateStructureNode(year)); })}
          onDelete={() => {
            if ((!year.modules.length && !year.terms.length) || window.confirm(`Delete "${year.title.en}" and all its semesters and subjects?`)) {
              change((draft) => { draft.years.splice(yearIndex, 1); });
            }
          }} />
      </div>
      <div className="structure-direct-modules">
        <p className="structure-group-label">Subjects for this stage</p>
        <ModulesEditor modules={year.modules} locale={locale} onChange={(modules) => change((draft) => { draft.years[yearIndex].modules = modules; })} />
      </div>
      {year.terms.map((term, termIndex) => <section className="structure-term-editor" key={term.id} aria-label={term.title.en}>
        <div className="structure-group-heading">
          <LocalizedInput title="Semester / term title" value={term.title} locale={locale} onChange={(title) => change((draft) => { draft.years[yearIndex].terms[termIndex].title = title; })} />
          <RowActions label={`${year.title.en} ${term.title.en}`} index={termIndex} count={year.terms.length}
            onMove={(offset) => change((draft) => { draft.years[yearIndex].terms = moveStructureItem(draft.years[yearIndex].terms, termIndex, offset); })}
            onDuplicate={() => change((draft) => { draft.years[yearIndex].terms.splice(termIndex + 1, 0, duplicateStructureNode(term)); })}
            onDelete={() => {
              if (!term.modules.length || window.confirm(`Delete "${term.title.en}" and all its subjects?`)) {
                change((draft) => { draft.years[yearIndex].terms.splice(termIndex, 1); });
              }
            }} />
        </div>
        <ModulesEditor modules={term.modules} locale={locale} onChange={(modules) => change((draft) => { draft.years[yearIndex].terms[termIndex].modules = modules; })} />
      </section>)}
      <button type="button" className="structure-add-term" onClick={() => change((draft) => { draft.years[yearIndex].terms.push(newTerm(year.terms.length)); })}>+ Add semester / term</button>
    </section>)}
    <div className="structure-toolbar">
      <button type="button" onClick={() => change((draft) => { draft.years.push(newYear(draft.years.length)); })}>+ Add year / stage</button>
      <button type="button" onClick={() => {
        try {
          const parsed = parseCourseStructure({ ...structure, enabled: true });
          setPreview(parsed); setError("");
        } catch (err) { setPreview(null); setError(err instanceof Error ? err.message : "Check the structure."); }
      }}>Preview course structure</button>
    </div>
    {error && <p className="structure-error" role="alert">{error}</p>}
    {preview && <div className="structure-preview">
      <div className="structure-preview-heading"><h3>Student preview</h3><button type="button" onClick={() => setPreview(null)}>Close preview</button></div>
      <CourseStructure structure={preview} locale={locale} />
    </div>}
  </div>;
}
