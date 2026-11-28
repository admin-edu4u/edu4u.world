"use client";

import { useMemo, useState } from "react";
import { readIntakeCalendar } from "@/lib/programmeCatalogue";

export type UniversityIntakeRow = {
  ui_id?: number;
  ui_month?: string | null;
  ui_status?: number | null;
};

type DraftRow = {
  key: string;
  ui_id?: number;
  title: string;
  year: string;
  text: string;
  ui_status: string;
};

function toDraft(row: UniversityIntakeRow, index: number): DraftRow {
  const calendar = row.ui_month ? readIntakeCalendar(String(row.ui_month)) : null;
  return {
    key: row.ui_id ? `id-${row.ui_id}` : `new-${index}-${crypto.randomUUID()}`,
    ui_id: row.ui_id,
    title: calendar?.title || "",
    year: calendar ? String(calendar.year) : String(new Date().getFullYear()),
    text: calendar?.text || "",
    ui_status: String(row.ui_status ?? 1),
  };
}

function emptyRow(): DraftRow {
  return toDraft({}, Date.now());
}

export function UniversityIntakesEditor({
  initialRows = [],
  fieldName = "university_intakes",
}: {
  initialRows?: UniversityIntakeRow[];
  fieldName?: string;
}) {
  const [rows, setRows] = useState<DraftRow[]>(() =>
    initialRows.length ? initialRows.map(toDraft) : [],
  );

  const payload = useMemo(
    () =>
      JSON.stringify(
        rows.map((row) => ({
          ui_id: row.ui_id || null,
          title: row.title.trim(),
          year: Number(row.year) || new Date().getFullYear(),
          text: row.text.trim(),
          ui_status: Number(row.ui_status) || 0,
        })),
      ),
    [rows],
  );

  const update = (key: string, patch: Partial<DraftRow>) => {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  };

  return (
    <div className="admin-discount-editor">
      <input type="hidden" name={fieldName} value={payload} />
      {!rows.length ? (
        <p className="admin-discount-empty">No intake calendars yet. Add year calendars shown on the university page.</p>
      ) : null}
      {rows.map((row, index) => (
        <div className="admin-discount-row" key={row.key}>
          <div className="admin-discount-row-head">
            <strong>Calendar {index + 1}</strong>
            <button
              type="button"
              className="admin-discount-remove"
              onClick={() => setRows((current) => current.filter((item) => item.key !== row.key))}
            >
              Remove
            </button>
          </div>
          <div className="admin-discount-grid">
            <label>
              <span>Title</span>
              <input
                className="form-control"
                value={row.title}
                onChange={(event) => update(row.key, { title: event.target.value })}
                placeholder="e.g. 2026 intakes"
              />
            </label>
            <label>
              <span>Year</span>
              <input
                className="form-control"
                type="number"
                min={2000}
                max={2100}
                value={row.year}
                onChange={(event) => update(row.key, { year: event.target.value })}
              />
            </label>
            <label className="admin-discount-span">
              <span>Calendar text</span>
              <textarea
                className="form-control"
                rows={3}
                value={row.text}
                onChange={(event) => update(row.key, { text: event.target.value })}
                placeholder="Month names or intake notes shown on the public page"
              />
            </label>
            <label>
              <span>Status</span>
              <select
                className="form-control"
                value={row.ui_status}
                onChange={(event) => update(row.key, { ui_status: event.target.value })}
              >
                <option value="1">Active</option>
                <option value="0">Hidden</option>
              </select>
            </label>
          </div>
        </div>
      ))}
      <button type="button" className="admin-discount-add" onClick={() => setRows((current) => [...current, emptyRow()])}>
        + Add intake calendar
      </button>
    </div>
  );
}
