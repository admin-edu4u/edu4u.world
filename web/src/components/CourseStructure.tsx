"use client";

import { useId, useRef, useState } from "react";
import { structureText, type CourseModule, type CourseStructure as Structure, type StructureLocale } from "@/lib/courseStructure";

const labels = {
  en: { title: "Course structure", subject: "Subject", code: "Code", credits: "Credits", type: "Type", core: "Core", elective: "Elective", other: "Other" },
  ch: { title: "课程结构", subject: "科目", code: "代码", credits: "学分", type: "类型", core: "核心", elective: "选修", other: "其他" },
  bm: { title: "Struktur kursus", subject: "Subjek", code: "Kod", credits: "Kredit", type: "Jenis", core: "Teras", elective: "Elektif", other: "Lain-lain" },
};

function ModuleList({ modules, locale }: { modules: CourseModule[]; locale: StructureLocale }) {
  const t = labels[locale];
  const hasCode = modules.some((module) => module.code);
  const hasCredits = modules.some((module) => module.credits !== null);
  const hasTypes = modules.some((module) => module.type !== "core");
  return <ul className="course-structure-modules">
    {modules.map((module) => <li key={module.id}>
      <span className="course-structure-subject">{structureText(module.name, locale).replace(/^(?:•|\u2022)+\s*/, "")}
        {hasCode && module.code && <span className="course-structure-code" aria-label={`${t.code}: ${module.code}`}>{module.code}</span>}
      </span>
      <span className="course-structure-meta">
        {hasTypes && <span>{t[module.type]}</span>}
        {hasCredits && <span>{module.credits !== null ? `${module.credits} ${t.credits.toLowerCase()}` : "—"}</span>}
      </span>
    </li>)}
  </ul>;
}

export function CourseStructure({ structure, locale = "en" }: { structure: Structure; locale?: StructureLocale }) {
  const [selected, setSelected] = useState("");
  const id = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const years = structure.years.filter((year) => year.modules.length || year.terms.some((term) => term.modules.length));
  const active = years.find((year) => year.id === selected) || years[0];
  if (!active) return null;
  const tabId = (yearId: string) => `${id}-tab-${yearId}`;
  return <div className="course-structure">
    {years.length > 1 && <div className="course-structure-tabs" role="tablist" aria-label={labels[locale].title}>
      {years.map((year, index) => <button key={year.id} ref={(el) => { refs.current[index] = el; }} type="button" role="tab" id={tabId(year.id)}
        aria-selected={active.id === year.id} aria-controls={`${id}-panel`} tabIndex={active.id === year.id ? 0 : -1}
        onClick={() => setSelected(year.id)} onKeyDown={(event) => {
          let target = index;
          if (event.key === "ArrowRight") target = (index + 1) % years.length;
          else if (event.key === "ArrowLeft") target = (index - 1 + years.length) % years.length;
          else if (event.key === "Home") target = 0;
          else if (event.key === "End") target = years.length - 1;
          else return;
          event.preventDefault(); setSelected(years[target].id); refs.current[target]?.focus();
        }}>{structureText(year.title, locale)}</button>)}
    </div>}
    <div id={`${id}-panel`} role={years.length > 1 ? "tabpanel" : undefined}
      aria-labelledby={years.length > 1 ? tabId(active.id) : undefined} tabIndex={years.length > 1 ? 0 : undefined}>
      {years.length === 1 && <h3 className="course-structure-year-title">{structureText(active.title, locale)}</h3>}
      {active.modules.length > 0 && <ModuleList modules={active.modules} locale={locale} />}
      {active.terms.filter((term) => term.modules.length).map((term) => <div className="course-structure-term" key={term.id}>
        <h3>{structureText(term.title, locale)}</h3><ModuleList modules={term.modules} locale={locale} />
      </div>)}
    </div>
  </div>;
}
