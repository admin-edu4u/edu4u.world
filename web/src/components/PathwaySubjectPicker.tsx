"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { X } from "@phosphor-icons/react/dist/ssr";
import { CustomDropdown } from "@/components/ui/CustomDropdown";
import { useT } from "@/components/LocaleProvider";
import {
  PATHWAY_STREAM_SUBJECT_NAMES,
  pickSubjectsForStream,
} from "@/lib/pathwayStreamSubjects";

const ALL_STREAM_SUBJECT_NAMES = new Set(
  Object.values(PATHWAY_STREAM_SUBJECT_NAMES).flatMap((names) =>
    names.map((name) => name.trim().toLowerCase().replace(/\s+/g, " ")),
  ),
);

function isKnownStreamElective(name: string) {
  return ALL_STREAM_SUBJECT_NAMES.has(name.trim().toLowerCase().replace(/\s+/g, " "));
}

export type PathwaySubjectSelection = {
  id: number;
  name: string;
  gradeId: number | null;
  grade?: string;
};

type SubjectPickerGrade = { sg_id: number; sg_grade: string };
type SubjectPickerItem = { id: number; name: string };
type SubjectPickerGroup = { name: string; data: SubjectPickerItem[] };

type CatalogResponse = {
  status: boolean;
  list?: SubjectPickerGroup[];
  preSelected?: SubjectPickerItem[];
  grade?: SubjectPickerGrade[];
};

type Props = {
  levelId?: number;
  stream?: number;
  levelLabel: string;
  value: PathwaySubjectSelection[];
  onChange: (next: PathwaySubjectSelection[]) => void;
};

function mergeSelections(
  current: PathwaySubjectSelection[],
  picked: SubjectPickerItem[],
): PathwaySubjectSelection[] {
  const byId = new Map(current.map((s) => [s.id, s]));
  for (const item of picked) {
    if (!byId.has(item.id)) {
      byId.set(item.id, { id: item.id, name: item.name, gradeId: null });
    }
  }
  const pickedIds = new Set(picked.map((p) => p.id));
  return [...byId.values()].filter((s) => pickedIds.has(s.id));
}

function catalogItems(groups: SubjectPickerGroup[], preSelected: SubjectPickerItem[]) {
  const items: SubjectPickerItem[] = [...preSelected];
  for (const group of groups) items.push(...group.data);
  return items;
}

export function PathwaySubjectPicker({ levelId, stream, levelLabel, value, onChange }: Props) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [groups, setGroups] = useState<SubjectPickerGroup[]>([]);
  const [preSelected, setPreSelected] = useState<SubjectPickerItem[]>([]);
  const [grades, setGrades] = useState<SubjectPickerGrade[]>([]);
  const [draftIds, setDraftIds] = useState<Set<number>>(new Set());
  const appliedKey = useRef<string | null>(null);
  const autoIdsRef = useRef<Set<number>>(new Set());
  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  useLayoutEffect(() => {
    valueRef.current = value;
    onChangeRef.current = onChange;
  }, [value, onChange]);

  const applyCatalog = useCallback((data: CatalogResponse, nextStream?: number) => {
    const nextGroups = data.list || [];
    const nextPre = data.preSelected || [];
    setGroups(nextGroups);
    setPreSelected(nextPre);
    setGrades(data.grade || []);

    if (!levelId) return;
    const key = `${levelId}:${nextStream ?? "none"}`;
    if (appliedKey.current === key) return;
    appliedKey.current = key;

    const streamItems = pickSubjectsForStream(catalogItems(nextGroups, nextPre), nextStream);
    const autoItems = [...nextPre, ...streamItems.filter((item) => !nextPre.some((pre) => pre.id === item.id))];
    const nextAutoIds = new Set(autoItems.map((item) => item.id));
    const previousAutoIds = autoIdsRef.current;
    autoIdsRef.current = nextAutoIds;

    const current = valueRef.current;
    const gradeLabels = new Map(data.grade?.map((option) => [option.sg_id, String(option.sg_grade)]));
    const withLabels = current.map((subject) => {
      const grade = subject.gradeId == null ? undefined : gradeLabels.get(subject.gradeId) ?? subject.grade;
      return grade === subject.grade ? subject : { ...subject, grade };
    });

    // Keep manual picks. Swap stream electives when the stream changes (including remounts).
    const preserved = withLabels.filter((subject) => {
      if (nextAutoIds.has(subject.id)) return true;
      if (previousAutoIds.size > 0) return !previousAutoIds.has(subject.id);
      return !isKnownStreamElective(subject.name);
    });
    const next = mergeSelections(preserved, [...preserved, ...autoItems]);
    if (next.length !== current.length || next.some((subject, index) => subject !== current[index])) {
      onChangeRef.current(next);
    }
  }, [levelId]);

  const fetchCatalog = useCallback(
    async (signal?: AbortSignal) => {
      if (!levelId) return;
      setLoading(true);
      try {
        const res = await fetch(`/api/subjects/by-level?level=${levelId}`, { signal });
        const data = (await res.json()) as CatalogResponse;
        if (signal?.aborted) return;
        if (!data.status) {
          setGroups([]);
          setPreSelected([]);
          setGrades([]);
          return;
        }
        applyCatalog(data, stream);
      } catch {
        // The picker can retry a failed request when opened again.
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [applyCatalog, levelId, stream],
  );

  useEffect(() => {
    appliedKey.current = null;
    const request = new AbortController();
    queueMicrotask(() => {
      if (!request.signal.aborted) void fetchCatalog(request.signal);
    });
    return () => request.abort();
  }, [levelId, stream, fetchCatalog]);

  function openModal() {
    if (!levelId) return;
    setDraftIds(new Set(value.map((v) => v.id)));
    setOpen(true);
    if (!loading && groups.length === 0 && preSelected.length === 0) {
      void fetchCatalog();
    }
  }

  const coreIds = useMemo(() => new Set(preSelected.map((item) => item.id)), [preSelected]);

  function toggleDraft(id: number) {
    if (coreIds.has(id)) return;
    setDraftIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function confirmModal() {
    const nameById = new Map<number, string>();
    for (const g of groups) {
      for (const item of g.data) nameById.set(item.id, item.name);
    }
    for (const item of preSelected) nameById.set(item.id, item.name);

    const pickedIds = new Set(draftIds);
    for (const id of coreIds) pickedIds.add(id);

    const picked: SubjectPickerItem[] = [];
    for (const id of pickedIds) {
      const name = nameById.get(id);
      if (name) picked.push({ id, name });
    }
    // Manual confirm replaces the auto-tracking set with whatever the user kept.
    autoIdsRef.current = new Set(picked.map((item) => item.id));
    onChange(mergeSelections(value, picked));
    setOpen(false);
  }

  function setGrade(subjectId: number, gradeId: number) {
    const grade = grades.find((option) => option.sg_id === gradeId)?.sg_grade;
    onChange(value.map((s) => (s.id === subjectId ? { ...s, gradeId, grade: grade == null ? undefined : String(grade) } : s)));
  }

  function removeSubject(subjectId: number) {
    if (coreIds.has(subjectId)) return;
    autoIdsRef.current.delete(subjectId);
    onChange(value.filter((subject) => subject.id !== subjectId));
  }

  const gradeOptions = useMemo(
    () => grades.map((g) => ({ value: String(g.sg_id), label: g.sg_grade })),
    [grades],
  );

  return (
    <div className="pathway-subject-picker">
      {value.length > 0 && (
        <div className="pathway-subject-results">
          {value.map((subject) => (
            <div key={subject.id} className="pathway-subject-result-row">
              <span className="pathway-subject-result-name">{subject.name}</span>
              <CustomDropdown
                className="pathway-subject-grade-dropdown"
                value={subject.gradeId != null ? String(subject.gradeId) : ""}
                options={gradeOptions}
                placeholder={t("grade")}
                onChange={(next) => setGrade(subject.id, Number(next))}
                disabled={gradeOptions.length === 0}
              />
              {coreIds.has(subject.id) ? (
                <span className="pathway-subject-remove-spacer" aria-hidden />
              ) : (
                <button
                  type="button"
                  className="pathway-subject-remove"
                  aria-label={`${t("remove")} ${subject.name}`}
                  onClick={() => removeSubject(subject.id)}
                >
                  <X weight="bold" size={16} aria-hidden />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="pathway-choices pathway-choices--hug">
        <button
          type="button"
          className="pathway-choice pathway-choice--pill"
          id="add_subject_btn"
          disabled={!levelId || loading}
          onClick={openModal}
        >
          {t("addSubjects")}
        </button>
      </div>

      {!levelId && (
        <p className="pathway-subject-hint">{t("pathwaySubjectSelectQual")}</p>
      )}

      {open && (
        <div className="pathway-subject-modal-overlay" role="presentation" onClick={() => setOpen(false)}>
          <div
            className="pathway-subject-modal edu-modal-content"
            role="dialog"
            aria-modal
            aria-labelledby="pathway-subject-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="pathway-subject-modal-title" className="pathway-subject-modal-title">
              {t("addSubjects")}
            </h3>
            <p className="pathway-subject-modal-sub">{levelLabel}</p>

            {loading && <p className="pathway-subject-hint">{t("loadingSubjects")}</p>}

            {!loading && preSelected.length > 0 && (
              <div className="pathway-subject-preselected">
                <span className="pathway-subject-preselected-label">{t("preselectedSubjects")}</span>
                <div className="pathway-choices pathway-choices--stagger">
                  {preSelected.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="pathway-choice pathway-choice--pill pathway-choice--compact is-active"
                      aria-disabled="true"
                      onClick={() => toggleDraft(item.id)}
                    >
                      {item.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {!loading &&
              groups.map((group) => (
                <div key={group.name} className="pathway-subject-group">
                  <span className="subject-heading">{group.name}</span>
                  <div className="pathway-choices pathway-choices--stagger">
                    {group.data.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={`pathway-choice pathway-choice--pill pathway-choice--compact${draftIds.has(item.id) ? " is-active" : ""}`}
                        onClick={() => toggleDraft(item.id)}
                      >
                        {item.name}
                      </button>
                    ))}
                  </div>
                </div>
              ))}

            {!loading && groups.length === 0 && preSelected.length === 0 && (
              <p className="pathway-subject-hint">{t("pathwaySubjectNoResults")}</p>
            )}

            <div className="pathway-subject-modal-actions">
              <button type="button" className="btn-cancel" onClick={() => setOpen(false)}>
                {t("cancel")}
              </button>
              <button type="button" className="home-btn-get-started-2 modal-confirm-btn" onClick={confirmModal}>
                {t("confirm")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
