"use client";

import { useId, useState } from "react";
import { AdminRichTextEditor } from "./AdminRichTextEditor";

type Kind = "input" | "textarea" | "richtext";
type Lang = "en" | "ch" | "bm";

const LANGS: { id: Lang; label: string }[] = [
  { id: "en", label: "English" },
  { id: "ch", label: "中文" },
  { id: "bm", label: "BM" },
];

export function AdminLocalizedField({
  name,
  label,
  kind = "input",
  required,
  defaultValue = "",
  defaultValueCh = "",
  defaultValueBm = "",
  rows = 3,
  type = "text",
}: {
  name: string;
  label: string;
  /** Kept for call-site compatibility. Localized fields always span a full row. */
  span?: 3 | 4 | 6 | 8 | 12;
  kind?: Kind;
  required?: boolean;
  defaultValue?: string;
  defaultValueCh?: string;
  defaultValueBm?: string;
  rows?: number;
  type?: string;
}) {
  const baseId = useId();
  const [en, setEn] = useState(defaultValue || "");
  const [ch, setCh] = useState(defaultValueCh || "");
  const [bm, setBm] = useState(defaultValueBm || "");

  const values: Record<Lang, string> = { en, ch, bm };
  const setters: Record<Lang, (value: string) => void> = {
    en: setEn,
    ch: setCh,
    bm: setBm,
  };

  function renderControl(lang: Lang) {
    const id = `${baseId}-${lang}`;
    const fieldName = lang === "en" ? name : `${name}__${lang}`;
    const value = values[lang];

    if (kind === "richtext") {
      return (
        <AdminRichTextEditor
          id={id}
          name={fieldName}
          value={value}
          onChange={(next) => setters[lang](next)}
          required={lang === "en" ? required : undefined}
        />
      );
    }

    const common = {
      id,
      name: fieldName,
      className: "form-control",
      value,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
        setters[lang](e.target.value),
    };

    if (kind === "textarea") {
      return (
        <textarea
          {...common}
          rows={rows}
          required={lang === "en" ? required : undefined}
        />
      );
    }

    return (
      <input
        {...common}
        type={type}
        required={lang === "en" ? required : undefined}
      />
    );
  }

  return (
    <div className={`admin-field admin-field-12 admin-localized-field${kind === "richtext" ? " is-richtext" : ""}`}>
      <div className="admin-localized-head">
        <span className="form-label" id={`${baseId}-label`}>
          {label}
        </span>
      </div>

      <div className="admin-localized-columns" role="group" aria-labelledby={`${baseId}-label`}>
        {LANGS.map((item) => (
          <div key={item.id} className="admin-localized-column">
            <label className="admin-localized-lang" htmlFor={`${baseId}-${item.id}`}>
              {item.label}
            </label>
            {renderControl(item.id)}
          </div>
        ))}
      </div>
    </div>
  );
}
