"use client";

import { useMemo, useState } from "react";
import { Q_LEVELS, SCHOLARSHIP_AWARD_MAX_DESC } from "@/lib/admin/constants";

const IMPORT_TIER_PREFIXES = ["workbook-tier|", "workbook-tier:"];

function displayDiscountDesc(desc: string) {
  for (const prefix of IMPORT_TIER_PREFIXES) {
    if (desc.startsWith(prefix)) return desc.slice(prefix.length);
  }
  return desc;
}

function storeDiscountDesc(display: string, previousStored: string) {
  const cleaned = display.trim();
  if (!cleaned) return "";
  for (const prefix of IMPORT_TIER_PREFIXES) {
    if (previousStored.startsWith(prefix)) return `${prefix}${cleaned}`;
  }
  return cleaned;
}

export type ScholarshipDiscountRow = {
  sd_id?: number;
  sd_level_id?: number | null;
  sd_count?: number | null;
  sd_grade?: string | null;
  sd_is_above?: number | null;
  sd_amt?: number | null;
  sd_percentage?: number | null;
  sd_desc?: string | null;
  sd_status?: number | null;
};

export type GradeOption = {
  id: string;
  label: string;
  levelId: number;
};

type DraftRow = {
  key: string;
  sd_id?: number;
  sd_level_id: string;
  sd_count: string;
  sd_grade: string;
  sd_is_above: string;
  sd_amt: string;
  sd_percentage: string;
  sd_desc: string;
  isMaxCap: boolean;
  sd_status: string;
};

function toDraft(row: ScholarshipDiscountRow, index: number): DraftRow {
  const desc = String(row.sd_desc || "");
  const isMaxCap = desc.trim() === SCHOLARSHIP_AWARD_MAX_DESC;
  return {
    key: row.sd_id ? `id-${row.sd_id}` : `new-${index}-${crypto.randomUUID()}`,
    sd_id: row.sd_id,
    sd_level_id: String(row.sd_level_id ?? 0),
    sd_count: String(row.sd_count ?? 0),
    sd_grade: String(row.sd_grade ?? ""),
    sd_is_above: String(row.sd_is_above ?? 0),
    sd_amt: String(row.sd_amt ?? 0),
    sd_percentage: String(row.sd_percentage ?? 0),
    sd_desc: isMaxCap ? "" : desc,
    isMaxCap,
    sd_status: String(row.sd_status ?? 1),
  };
}

function emptyRow(): DraftRow {
  return toDraft({}, Date.now());
}

function gradesForLevel(grades: GradeOption[], levelId: string) {
  const level = Number(levelId) || 0;
  if (level <= 0) return grades;
  return grades.filter((grade) => grade.levelId === level);
}

export function ScholarshipDiscountEditor({
  initialRows = [],
  fieldName = "scholarship_discounts",
  levelOptions = Q_LEVELS,
  grades = [],
}: {
  initialRows?: ScholarshipDiscountRow[];
  fieldName?: string;
  levelOptions?: Record<number, string>;
  /** subject_grades options used for the cascading Grade dropdown. */
  grades?: GradeOption[];
}) {
  const [rows, setRows] = useState<DraftRow[]>(() =>
    initialRows.length ? initialRows.map(toDraft) : [],
  );

  const gradesById = useMemo(() => {
    const map = new Map<string, GradeOption>();
    for (const grade of grades) map.set(grade.id, grade);
    return map;
  }, [grades]);

  const payload = useMemo(
    () =>
      JSON.stringify(
        rows.map((row) => ({
          sd_id: row.sd_id || null,
          sd_level_id: Number(row.sd_level_id) || 0,
          sd_count: Number(row.sd_count) || 0,
          sd_grade: row.sd_grade.trim() || "0",
          sd_is_above: Number(row.sd_is_above) || 0,
          sd_amt: Number(row.sd_amt) || 0,
          sd_percentage: Number(row.sd_percentage) || 0,
          sd_desc: row.isMaxCap
            ? SCHOLARSHIP_AWARD_MAX_DESC
            : storeDiscountDesc(displayDiscountDesc(row.sd_desc), row.sd_desc) || null,
          sd_status: Number(row.sd_status) || 0,
        })),
      ),
    [rows],
  );

  const update = (key: string, patch: Partial<DraftRow>) => {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  };

  const changeLevel = (key: string, levelId: string) => {
    setRows((current) =>
      current.map((row) => {
        if (row.key !== key) return row;
        const options = gradesForLevel(grades, levelId);
        const gradeStillValid = options.some((grade) => grade.id === row.sd_grade);
        return {
          ...row,
          sd_level_id: levelId,
          sd_grade: gradeStillValid ? row.sd_grade : "",
        };
      }),
    );
  };

  return (
    <div className="admin-discount-editor">
      <input type="hidden" name={fieldName} value={payload} />
      {!rows.length ? (
        <p className="admin-discount-empty">No award tiers yet. Add rows for grade tables or a max award cap.</p>
      ) : null}
      {rows.map((row, index) => {
        const levelGradeOptions = gradesForLevel(grades, row.sd_level_id);
        const selectedGrade = gradesById.get(row.sd_grade);
        const orphanGrade = row.sd_grade
          && row.sd_grade !== "0"
          && !levelGradeOptions.some((grade) => grade.id === row.sd_grade);

        return (
          <div className="admin-discount-row" key={row.key}>
            <div className="admin-discount-row-head">
              <strong>Tier {index + 1}</strong>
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
                <span>Level</span>
                <select
                  className="form-control"
                  value={row.sd_level_id}
                  onChange={(event) => changeLevel(row.key, event.target.value)}
                >
                  <option value="0">Any / general</option>
                  {Object.entries(levelOptions).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>Course / description</span>
                <input
                  className="form-control"
                  value={row.isMaxCap ? "Max award cap" : displayDiscountDesc(row.sd_desc)}
                  disabled={row.isMaxCap}
                  onChange={(event) =>
                    update(row.key, {
                      sd_desc: storeDiscountDesc(event.target.value, row.sd_desc),
                    })
                  }
                  placeholder="e.g. SPM: 8 As and above (RM 8,000)"
                />
              </label>
              <label>
                <span>Grade</span>
                {grades.length > 0 ? (
                  <>
                    <select
                      className="form-control"
                      value={row.sd_grade || ""}
                      disabled={row.isMaxCap}
                      onChange={(event) => update(row.key, { sd_grade: event.target.value })}
                    >
                      <option value="">Select grade</option>
                      {orphanGrade ? (
                        <option value={row.sd_grade}>
                          {selectedGrade?.label || `Grade #${row.sd_grade}`}
                        </option>
                      ) : null}
                      {levelGradeOptions.map((grade) => (
                        <option key={grade.id} value={grade.id}>
                          {grade.label}
                        </option>
                      ))}
                    </select>
                    {selectedGrade && Number(row.sd_is_above) === 1 ? (
                      <small className="admin-discount-grade-hint">
                        {selectedGrade.label} and above
                      </small>
                    ) : null}
                  </>
                ) : (
                  <input
                    className="form-control"
                    value={row.sd_grade}
                    disabled={row.isMaxCap}
                    onChange={(event) => update(row.key, { sd_grade: event.target.value })}
                    placeholder="e.g. A- / 3.5"
                  />
                )}
              </label>
              <label>
                <span>Count</span>
                <input
                  className="form-control"
                  type="number"
                  min={0}
                  value={row.sd_count}
                  onChange={(event) => update(row.key, { sd_count: event.target.value })}
                />
              </label>
              <label>
                <span>Percentage</span>
                <input
                  className="form-control"
                  type="number"
                  min={0}
                  step="0.01"
                  value={row.sd_percentage}
                  onChange={(event) => update(row.key, { sd_percentage: event.target.value })}
                />
              </label>
              <label>
                <span>Amount (RM)</span>
                <input
                  className="form-control"
                  type="number"
                  min={0}
                  step="0.01"
                  value={row.sd_amt}
                  onChange={(event) => update(row.key, { sd_amt: event.target.value })}
                />
              </label>
              <label>
                <span>Above grade</span>
                <select
                  className="form-control"
                  value={row.sd_is_above}
                  onChange={(event) => update(row.key, { sd_is_above: event.target.value })}
                >
                  <option value="0">No</option>
                  <option value="1">Yes</option>
                </select>
              </label>
              <label>
                <span>Status</span>
                <select
                  className="form-control"
                  value={row.sd_status}
                  onChange={(event) => update(row.key, { sd_status: event.target.value })}
                >
                  <option value="1">Active</option>
                  <option value="0">Hidden</option>
                </select>
              </label>
              <label className="admin-discount-check">
                <input
                  type="checkbox"
                  checked={row.isMaxCap}
                  onChange={(event) =>
                    update(row.key, {
                      isMaxCap: event.target.checked,
                      sd_desc: event.target.checked ? "" : row.sd_desc,
                      sd_grade: event.target.checked ? "" : row.sd_grade,
                    })
                  }
                />
                <span>Max award cap (used for “up to” amounts, not the grade table)</span>
              </label>
            </div>
          </div>
        );
      })}
      <button type="button" className="admin-discount-add" onClick={() => setRows((current) => [...current, emptyRow()])}>
        + Add award tier
      </button>
    </div>
  );
}
