"use client";

import { MagnifyingGlass, MapPin } from "@phosphor-icons/react/dist/ssr";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { CustomDropdown } from "@/components/ui/CustomDropdown";
import { useT } from "@/components/LocaleProvider";
import { keepFacetOptions, type ExploreFilterFacets } from "@/lib/exploreFilterFacets";
import { translateCourseFeeLabel } from "@/lib/courseFeeLabels";
import { appendScholarshipAwardQuery } from "@/lib/clientScholarshipAward";

// -- Types --
interface StudyField { c_id: number; c_name: string; }
interface StateOption { state_id: number; state_name: string; }

interface UniItem {
  id: number; url: string; name: string; img: string;
  ttl_course: number; ttl_scholarship: number;
  has_branch: boolean; ttl_branch: number;
  state: string; country?: string; location?: string;
}

interface CourseItem {
  id: number; url_code: string; name: string;
  uni_name: string; uni_logo: string;
  duration: string; intake: string;
  ttl_fees: string; deals: string; scholarship: string; ttl_amt: string;
  ttl_original?: string;
  scholarship_eligible?: boolean;
  campus?: string; fee_basis?: string; fee_year?: number | null; fee_label?: string;
  fee_items?: { name: string; amount: number }[];
}

interface ScholarshipItem {
  id: number; url_code: string; name: string;
  uni_name: string; uni_logo: string;
  applicable: string; has_all_cat: boolean;
  has_interview: string; requirement: string; max_discount: string;
}

// -- Helpers --
function buildQuery(params: Record<string, string | string[]>): string {
  const parts: string[] = [];
  for (const [key, val] of Object.entries(params)) {
    if (Array.isArray(val)) {
      val.forEach((v) => { if (v) parts.push(`${key}[]=${encodeURIComponent(v)}`); });
    } else if (val) {
      parts.push(`${key}=${encodeURIComponent(val)}`);
    }
  }
  return parts.join("&");
}

// -- Icons --
function SearchIcon() {
  return <MagnifyingGlass weight="light" size={24} color="#999999" />;
}

function LocationIcon({ size = 24 }: { size?: number }) {
  return <MapPin weight="light" size={size} color="#999999" />;
}// -- Sub-components --

function AccordionSection({
  id, title, open, onToggle, children,
}: {
  id: string; title: string; open: boolean;
  onToggle: () => void; children: React.ReactNode;
}) {
  return (
    <div className="accordion-item">
      <h2 className="accordion-header" id={`${id}_hdr`}>
        <button
          className={`accordion-button${open ? "" : " collapsed"}`}
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={`${id}_body`}
        >
          {title}
        </button>
      </h2>
      <div
        id={`${id}_body`}
        className={`accordion-collapse collapse${open ? " show" : ""}`}
        aria-labelledby={`${id}_hdr`}
      >
        <div className="accordion-body">{children}</div>
      </div>
    </div>
  );
}

function FilterAccordion({
  id, title, open, onToggle, name, options, checked, onChange,
}: {
  id: string;
  title: string;
  open: boolean;
  onToggle: () => void;
  name: string;
  options: { value: string; label: string }[];
  checked: string[];
  onChange: (vals: string[]) => void;
}) {
  if (!options.length) return null;
  return (
    <AccordionSection id={id} title={title} open={open} onToggle={onToggle}>
      <CheckboxGroup name={name} options={options} checked={checked} onChange={onChange} />
    </AccordionSection>
  );
}

function FilterGroup({
  title, children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const items = (Array.isArray(children) ? children : [children]).filter(Boolean);
  if (!items.length) return null;
  return (
    <>
      <span className="explore-filter-title">{title}</span>
      <div className="explore-filter-section">
        <div className="accordion">{items}</div>
      </div>
    </>
  );
}

// Imported records can share a display label while retaining distinct IDs.
// Select every matching ID so deduplicating the UI does not exclude results.
function groupFilterOptions(options: { value: string; label: string }[]) {
  const groups = new Map<string, { label: string; values: string[] }>();
  for (const option of options) {
    const label = option.label.trim().replace(/\s+/g, " ");
    if (!label) continue;
    const key = label.normalize("NFKC").toLowerCase();
    const group = groups.get(key);
    if (group) {
      if (!group.values.includes(option.value)) group.values.push(option.value);
    } else groups.set(key, { label, values: [option.value] });
  }
  return [...groups.values()];
}

function CheckboxGroup({
  name, options, checked, onChange,
}: {
  name: string;
  options: { value: string; label: string }[];
  checked: string[];
  onChange: (vals: string[]) => void;
}) {  return (
    <>
      {groupFilterOptions(options).map((opt, i) => (
        <div className="form-check form-check-custom form-check-sm explore-filter-option" key={opt.values[0]}>
          <input
            className="form-check-input"
            type="checkbox"
            name={name}
            value={opt.values[0]}
            id={`${name}_${i}`}
            checked={opt.values.some((value) => checked.includes(value))}
            onChange={(e) => {
              if (e.target.checked) {
                onChange([...new Set([...checked, ...opt.values])]);
              } else {
                onChange(checked.filter((v) => !opt.values.includes(v)));
              }
            }}
          />
          <label className="form-check-label" htmlFor={`${name}_${i}`}>
            {opt.label}
          </label>
        </div>
      ))}
    </>
  );
}

// -- Mobile filter pills: horizontal scrollable row, one panel open at a
//    time; shares the same filter state as the desktop accordion sidebar --
function MobileFilterBar({
  sections, onReset, resetLabel,
}: {
  sections: {
    id: string; title: string;
    options: { value: string; label: string }[];
    checked: string[];
    onChange: (vals: string[]) => void;
  }[];
  onReset: () => void;
  resetLabel: string;
}) {
  const t = useT();
  const [openId, setOpenId] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const visible = sections.filter((section) => section.options.length > 0);
  const active = visible.find((s) => s.id === openId) || null;
  useEffect(() => {
    if (!openId || !active) return;
    const dialog = dialogRef.current;
    dialog?.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; dialog?.close(); };
  }, [openId, active]);
  return (
    <div className="explore-mobile-filters">
      <div className="explore-mobile-pills">
        {visible.map((s) => (
          <button
            key={s.id}
            type="button"
            className={`explore-mobile-pill${openId === s.id ? " active" : ""}`}
            aria-expanded={openId === s.id}
            onClick={() => setOpenId(openId === s.id ? null : s.id)}
          >
            {s.title}
            {s.checked.length > 0 && (
              <span className="explore-pill-count">{groupFilterOptions(s.options).filter((group) => group.values.some((value) => s.checked.includes(value))).length}</span>
            )}
          </button>
        ))}
        {visible.some((section) => section.checked.length > 0) && <button
          type="button"
          className="explore-mobile-pill explore-pill-reset"
          onClick={onReset}
        >
          {resetLabel}
        </button>}
      </div>
      {active && (
        <dialog ref={dialogRef} className="explore-filter-sheet" aria-label={active.title} onClose={() => setOpenId(null)} onClick={(e) => { if (e.target === e.currentTarget) setOpenId(null); }}>
          <div className="explore-filter-sheet-inner">
          <div className="edu-filter-handle" aria-hidden="true" />
          <header><h2>{active.title}</h2><button type="button" aria-label={t("closeFilters")} onClick={() => setOpenId(null)}>×</button></header>
          <div className="explore-filter-sheet-options">
          <CheckboxGroup
            name={`m_${active.id}`}
            options={active.options}
            checked={active.checked}
            onChange={active.onChange}
          />
          </div>
          <button type="button" className="explore-filter-sheet-done" onClick={() => setOpenId(null)}>Done</button>
          </div>
        </dialog>
      )}
    </div>
  );
}

function UniCard({ item }: { item: UniItem }) {
  const t = useT();
  return (
    <div className="col-6 mt-5">
      <a href={`/university/${item.url}`} className="text-decoration-none uni-card-link">
        <div className="col-12 explore-uni-outter uni-card">
          <div className="uni-card-logo">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {item.img && <img width={160} height={80} loading="lazy" className="uni-img" src={item.img} alt={item.name} />}
          </div>
          <span className="d-block uni-name uni-card-name">{item.name}</span>
          <span className="uni-location d-block uni-card-location">
            <LocationIcon size={13} />
            {(() => {
              const place = item.location || [item.state, item.country].filter(Boolean).join(", ");
              if (!place) return null;
              return item.has_branch && item.ttl_branch > 0 ? `${place} +${item.ttl_branch} more` : place;
            })()}
          </span>
          <div className="uni-card-stats">
            <span className="uni-card-stat">
              <b>{item.ttl_course}</b> {t("courses")}
            </span>
            <span className="uni-card-stat">
              <b>{item.ttl_scholarship}</b> {t("scholarship")}
            </span>
          </div>
        </div>
      </a>
    </div>
  );
}

function UniCardSkeleton() {
  return (
    <div className="col-6 mt-5" aria-hidden="true">
      <div className="col-12 explore-uni-outter uni-card explore-course-skeleton">
        <div className="uni-card-logo">
          <span className="explore-skeleton-block explore-skeleton-uni-logo" />
        </div>
        <span className="explore-skeleton-block explore-skeleton-title" />
        <span className="explore-skeleton-block explore-skeleton-subtitle" />
        <div className="uni-card-stats explore-skeleton-rows">
          <span className="explore-skeleton-block explore-skeleton-row" />
          <span className="explore-skeleton-block explore-skeleton-row" />
        </div>
      </div>
    </div>
  );
}

function CourseCardSkeleton() {
  return (
    <div className="col-6 col-md-6 mt-5" aria-hidden="true">
      <div className="col-12 explore-course-outter explore-course-skeleton">
        <div className="course-card-content">
          <div className="course-card-heading">
            <span className="explore-skeleton-block explore-skeleton-logo" />
            <span className="explore-skeleton-block explore-skeleton-title" />
            <span className="explore-skeleton-block explore-skeleton-subtitle" />
          </div>
          <div className="separator my-5" />
          <div className="course-card-meta col-12 row">
            <div className="col-3">
              <span className="explore-skeleton-block explore-skeleton-label" />
              <span className="explore-skeleton-block explore-skeleton-value" />
            </div>
            <div className="col-9">
              <span className="explore-skeleton-block explore-skeleton-label" />
              <span className="explore-skeleton-block explore-skeleton-value explore-skeleton-value--wide" />
            </div>
          </div>
          <div className="separator my-5" />
          <div className="course-card-fees explore-skeleton-rows">
            <span className="explore-skeleton-block explore-skeleton-row" />
            <span className="explore-skeleton-block explore-skeleton-row" />
            <span className="explore-skeleton-block explore-skeleton-row" />
          </div>
          <div className="course-card-footer">
            <div className="separator my-5" />
            <span className="explore-skeleton-block explore-skeleton-row explore-skeleton-value--wide" />
          </div>
        </div>
      </div>
    </div>
  );
}

function ScholarshipCardSkeleton() {
  return (
    <div className="col-6 col-md-6 mt-5" aria-hidden="true">
      <div className="col-12 explore-course-outter explore-course-skeleton">
        <div className="scholarship-card-content">
          <div className="scholarship-card-heading">
            <span className="explore-skeleton-block explore-skeleton-logo" />
            <span className="explore-skeleton-block explore-skeleton-title" />
            <span className="explore-skeleton-block explore-skeleton-subtitle" />
          </div>
          <div className="separator my-5" />
          <div className="scholarship-card-applicable">
            <span className="explore-skeleton-block explore-skeleton-label" />
            <span className="explore-skeleton-block explore-skeleton-value explore-skeleton-value--wide" />
          </div>
          <div className="separator my-5" />
          <div className="scholarship-card-facts explore-skeleton-rows">
            <span className="explore-skeleton-block explore-skeleton-row" />
            <span className="explore-skeleton-block explore-skeleton-row" />
            <span className="explore-skeleton-block explore-skeleton-row" />
          </div>
          <div className="scholarship-card-footer">
            <div className="separator my-5" />
            <span className="explore-skeleton-block explore-skeleton-row explore-skeleton-value--wide" />
            <span className="explore-skeleton-block explore-skeleton-btn" />
          </div>
        </div>
      </div>
    </div>
  );
}

function CourseCard({ item }: { item: CourseItem }) {
  const t = useT();
  const feeItems = item.fee_items?.filter((fee) => fee.amount > 0) || [];
  return (
    <div className="col-6 col-md-6 mt-5">
      <a href={`/course-details/${item.url_code}`} className="text-decoration-none">
        <div className="col-12 explore-course-outter">
          <div className="course-card-content">
            <div className="course-card-heading">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {item.uni_logo
                ? <img width={64} height={64} loading="lazy" className="course-uni-img" src={item.uni_logo} alt={item.uni_name} />
                : <span className="course-uni-img course-uni-img--empty" aria-hidden="true" />}
              <span className="d-block uni-name mt-5 mb-3" title={item.name}>{item.name}</span>
              <span className="uni-location d-block">{item.uni_name}{item.campus ? ` · ${item.campus}` : ""}</span>
            </div>
            <div className="separator my-5"></div>
            <div className="course-card-meta col-12 row">
              <div className="col-3">
                <span className="uni-location d-block">{t("durationLabel")}</span>
                <span className="uni-total d-block pt-2">{item.duration}</span>
              </div>
              <div className="col-9">
                <span className="uni-location d-block">{t("intake")}</span>
                <span className="uni-total d-block pt-2">{item.intake}</span>
              </div>
            </div>
            <div className="separator my-5"></div>
            <div className="course-card-fees">
              <div className="d-flex justify-content-between">
                <span className="uni-location">{t("courseFeeLabel")}</span>
                <span className="uni-total" title={item.fee_basis}>{item.ttl_fees}</span>
              </div>
              {feeItems.map((fee) => (
                <div className="d-flex justify-content-between" key={`${fee.name}-${fee.amount}`}>
                  <span className="uni-location">{translateCourseFeeLabel(fee.name, t)}</span>
                  <span className="uni-total">RM{fee.amount.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                </div>
              ))}
              {item.scholarship.startsWith("-") && (
                <div className="d-flex justify-content-between course-card-scholarship">
                  <span className="uni-location">
                    {item.scholarship_eligible
                      ? t("courseScholarshipDiscount")
                      : t("courseScholarshipUpTo")}
                  </span>
                  <span
                    className="course-card-scholarship-value"
                    title={
                      item.scholarship_eligible
                        ? t("exploreScholarshipEligibleHint")
                        : t("exploreScholarshipDiscountHint")
                    }
                  >
                    {item.scholarship}
                  </span>
                </div>
              )}
            </div>
            <div className="course-card-footer">
              <div className="separator my-5"></div>
              <span className="uni-total text-end course-card-total">
                {item.ttl_original && <span className="ttl-amt-original">{item.ttl_original}</span>}
                <span className={`ttl-amt${item.ttl_original ? " ttl-amt--discounted" : ""}`}>{item.ttl_amt}</span>
              </span>
            </div>
          </div>
        </div>
      </a>
    </div>
  );
}

function ScholarshipCard({ item }: { item: ScholarshipItem }) {
  const t = useT();
  const applicable = item.has_all_cat ? t("exploreAllFields") : item.applicable;
  return (
    <div className="col-6 col-md-6 mt-5">
      <a href={`/scholarship/${item.url_code}`} className="text-decoration-none">
        <div className="col-12 explore-course-outter">
          <div className="scholarship-card-content">
            <div className="scholarship-card-heading">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {item.uni_logo
                ? <img width={64} height={64} loading="lazy" className="course-uni-img" src={item.uni_logo} alt={item.uni_name} />
                : <span className="course-uni-img course-uni-img--empty" aria-hidden="true" />}
              <span className="d-block uni-name mt-5 mb-3" title={item.name}>{item.name}</span>
              <span className="uni-location d-block">{item.uni_name}</span>
            </div>
            <div className="separator my-5"></div>
            <div className="scholarship-card-applicable">
              <span className="uni-location d-block">{t("applicableFor")}</span>
              <span className="uni-total d-block pt-2" data-applicable="true" title={applicable}>{applicable}</span>
            </div>
            <div className="separator my-5"></div>
            <div className="scholarship-card-facts">
              <div className="d-flex justify-content-between">
                <span className="uni-location">{t("interviewRequired")}</span>
                <span className="uni-total">{item.has_interview}</span>
              </div>
              <div className="d-flex justify-content-between">
                <span className="uni-location">{t("approval")}</span>
                <span className="uni-total">{t("instantApproval")}</span>
              </div>
              <div className="d-flex justify-content-between scholarship-card-requirement">
                <span className="uni-location">{t("requirements")}</span>
                <span className="uni-total" title={item.requirement || "—"}>
                  {item.requirement || "—"}
                </span>
              </div>
            </div>
            <div className="scholarship-card-footer">
              <div className="separator my-5"></div>
              <div className="d-flex justify-content-between scholarship-card-award">
                <span className="uni-location">{t("feesWaiver")}</span>
                <span className="scholarship-card-award-value">{item.max_discount || "—"}</span>
              </div>
              <span className="w-100 apply-scholarship-btn">
                {t("pathway360")} - {t("applicable")}
              </span>
            </div>
          </div>
        </div>
      </a>
    </div>
  );
}

function EmptyState({ msg }: { msg: string }) {
  return (
    <div role="status" className="col-12 mt-5" style={{ color: "#999", textAlign: "center" }}>
      {msg}
    </div>
  );
}

// -- Main component --

export type ExploreType = "university" | "course" | "scholarship";

export default function ExploreClient({
  type,
  studyFields,
  scholarshipFields,
  states,
  facets,
}: {
  type: ExploreType;
  studyFields: StudyField[];
  scholarshipFields: StudyField[];
  states: StateOption[];
  facets: ExploreFilterFacets;
}) {
  const t = useT();

  const levelOptions = useMemo(
    () => keepFacetOptions(
      type === "scholarship"
        ? [
          { value: "1", label: t("exploreLevelFoundation") },
          { value: "2", label: t("levelPreU") },
          { value: "3", label: t("exploreLevelDiploma") },
          { value: "4", label: t("exploreLevelDegree") },
          { value: "5", label: t("exploreLevelMasters") },
          { value: "6", label: t("exploreLevelPhd") },
          { value: "7", label: t("levelProfessional") },
        ]
        : [
          { value: "1", label: t("exploreLevelFoundation") },
          { value: "3", label: t("exploreLevelDiploma") },
          { value: "4", label: t("exploreLevelDegree") },
          { value: "5", label: t("exploreLevelMasters") },
          { value: "6", label: t("exploreLevelPhd") },
        ],
      facets.levels,
    ),
    [t, type, facets.levels],
  );
  const scholarshipRanges = useMemo(
    () => keepFacetOptions([
      { value: "1", label: t("none") },
      { value: "2", label: t("exploreSchRange2") },
      { value: "3", label: t("exploreSchRange3") },
      { value: "4", label: t("exploreSchRange4") },
      { value: "5", label: t("exploreSchRange5") },
    ], facets.scholarships),
    [t, facets.scholarships],
  );
  const feeRanges = useMemo(
    () => keepFacetOptions([
      { value: "1", label: t("exploreFeeBelow20k") },
      { value: "2", label: t("exploreFee20to40k") },
      { value: "3", label: t("exploreFee40to60k") },
      { value: "4", label: t("exploreFee60to80k") },
      { value: "5", label: t("exploreFee80to100k") },
      { value: "6", label: t("exploreFeeAbove100k") },
    ], facets.fees),
    [t, facets.fees],
  );
  const durationOptions = useMemo(
    () => keepFacetOptions(
      [1, 2, 3, 4, 5].map((n) => ({
        value: String(n),
        label: `${n} ${n === 1 ? t("yearSingular") : t("years")}`,
      })),
      facets.durations,
    ),
    [t, facets.durations],
  );
  const monthOptions = useMemo(
    () => keepFacetOptions(
      (
        [
          "january", "february", "march", "april", "may", "june",
          "july", "august", "september", "october", "november", "december",
        ] as const
      ).map((key, i) => ({ value: String(i + 1), label: t(key) })),
      facets.months,
    ),
    [t, facets.months],
  );
  const countryOptions = useMemo(
    () => keepFacetOptions([
      { value: "129", label: t("malaysia") },
      { value: "192", label: t("singapore") },
      { value: "13", label: t("australia") },
      { value: "826", label: t("unitedKingdom") },
      { value: "840", label: t("unitedStates") },
    ], facets.countries),
    [t, facets.countries],
  );

  // Accordion open state (shared across tabs)
  const [openAcc, setOpenAcc] = useState<Record<string, boolean>>({});
  const toggle = useCallback(
    (id: string) => setOpenAcc((p) => ({ ...p, [id]: !p[id] })),
    []
  );

  // -- University filter state --
  const [uniSearch, setUniSearch] = useState("");
  const [uniSort, setUniSort] = useState("1");
  const [uniStudyField, setUniStudyField] = useState<string[]>([]);
  const [uniLevel, setUniLevel] = useState<string[]>([]);
  const [uniScholarship, setUniScholarship] = useState<string[]>([]);
  const [uniCountry, setUniCountry] = useState<string[]>([]);
  const [uniState, setUniState] = useState<string[]>([]);
  const [uniList, setUniList] = useState<UniItem[] | null>(null);
  const [uniError, setUniError] = useState(false);
  const [uniLoading, setUniLoading] = useState(false);
  const [uniLoadingMore, setUniLoadingMore] = useState(false);
  const [uniPage, setUniPage] = useState(1);
  const [uniHasMore, setUniHasMore] = useState(false);
  const uniLoadMoreRef = useRef<HTMLDivElement | null>(null);
  const uniRequestId = useRef(0);

  // -- Course filter state --
  const [courseSearch, setCourseSearch] = useState("");
  const [courseSort, setCourseSort] = useState("1");
  const [courseStudyField, setCourseStudyField] = useState<string[]>([]);
  const [courseLevel, setCourseLevel] = useState<string[]>([]);
  const [courseScholarship, setCourseScholarship] = useState<string[]>([]);
  const [courseFee, setCourseFee] = useState<string[]>([]);
  const [courseDuration, setCourseDuration] = useState<string[]>([]);
  const [courseMonth, setCourseMonth] = useState<string[]>([]);
  const [courseCountry, setCourseCountry] = useState<string[]>([]);
  const [courseState, setCourseState] = useState<string[]>([]);
  const [courseList, setCourseList] = useState<CourseItem[] | null>(null);
  const [courseError, setCourseError] = useState(false);
  const [courseLoading, setCourseLoading] = useState(false);
  const [courseLoadingMore, setCourseLoadingMore] = useState(false);
  const [coursePage, setCoursePage] = useState(1);
  const [courseHasMore, setCourseHasMore] = useState(false);
  const courseLoadMoreRef = useRef<HTMLDivElement | null>(null);
  const courseRequestId = useRef(0);

  // -- Scholarship filter state --
  const [schSearch, setSchSearch] = useState("");
  const [schSort, setSchSort] = useState("1");
  const [schCountry, setSchCountry] = useState<string[]>([]);
  const [schState, setSchState] = useState<string[]>([]);
  const [schStudyField, setSchStudyField] = useState<string[]>([]);
  const [schLevel, setSchLevel] = useState<string[]>([]);
  const [schList, setSchList] = useState<ScholarshipItem[] | null>(null);
  const [schError, setSchError] = useState(false);
  const [schLoading, setSchLoading] = useState(false);
  const [schLoadingMore, setSchLoadingMore] = useState(false);
  const [schPage, setSchPage] = useState(1);
  const [schHasMore, setSchHasMore] = useState(false);
  const schLoadMoreRef = useRef<HTMLDivElement | null>(null);
  const schRequestId = useRef(0);

  // -- Fetch functions --
  const uniQuery = useMemo(() => buildQuery({
    search: uniSearch,
    sort: uniSort,
    study_field: uniStudyField,
    level: uniLevel,
    scholarship: uniScholarship,
    country: uniCountry,
    state: uniState,
    limit: "6",
  }), [uniSearch, uniSort, uniStudyField, uniLevel, uniScholarship, uniCountry, uniState]);

  const fetchUnis = useCallback(async (page = 1, append = false) => {
    const requestId = ++uniRequestId.current;
    if (append) setUniLoadingMore(true);
    else {
      setUniLoading(true);
      setUniError(false);
      setUniHasMore(false);
    }
    try {
      const qs = `${uniQuery}${uniQuery ? "&" : ""}page=${page}`;
      const res = await fetch(`/api/explore/universities?${qs}`);
      const data = await res.json();
      if (requestId !== uniRequestId.current) return;
      if (!data.status) {
        if (!append) {
          setUniList([]);
          setUniError(true);
        }
        setUniHasMore(false);
        return;
      }
      const nextList: UniItem[] = data.list || [];
      setUniError(false);
      setUniList((current) => {
        if (!append || !current) return nextList;
        const seen = new Set(current.map((item) => item.id));
        return [...current, ...nextList.filter((item) => !seen.has(item.id))];
      });
      setUniPage(page);
      setUniHasMore(Boolean(data.hasMore));
    } catch {
      if (requestId !== uniRequestId.current) return;
      if (!append) {
        setUniList([]);
        setUniError(true);
      }
      setUniHasMore(false);
    } finally {
      if (requestId === uniRequestId.current) {
        setUniLoading(false);
        setUniLoadingMore(false);
      }
    }
  }, [uniQuery]);

  const courseQuery = useMemo(() => buildQuery({
    search: courseSearch,
    sort: courseSort,
    study_field: courseStudyField,
    level: courseLevel,
    scholarship: courseScholarship,
    fee: courseFee,
    duration: courseDuration,
    month: courseMonth,
    country: courseCountry,
    state: courseState,
    limit: "6",
  }), [courseSearch, courseSort, courseStudyField, courseLevel, courseScholarship, courseFee, courseDuration, courseMonth, courseCountry, courseState]);

  const fetchCourses = useCallback(async (page = 1, append = false) => {
    const requestId = ++courseRequestId.current;
    if (append) setCourseLoadingMore(true);
    else {
      setCourseLoading(true);
      setCourseError(false);
      setCourseHasMore(false);
    }
    try {
      const params = new URLSearchParams(courseQuery);
      params.set("page", String(page));
      appendScholarshipAwardQuery(params);
      const res = await fetch(`/api/explore/courses?${params.toString()}`);
      const data = await res.json();
      if (requestId !== courseRequestId.current) return;
      if (!data.status) {
        if (!append) {
          setCourseList([]);
          setCourseError(true);
        }
        setCourseHasMore(false);
        return;
      }
      const nextList: CourseItem[] = data.list || [];
      setCourseError(false);
      setCourseList((current) => {
        if (!append || !current) return nextList;
        const seen = new Set(current.map((item) => item.id));
        return [...current, ...nextList.filter((item) => !seen.has(item.id))];
      });
      setCoursePage(page);
      setCourseHasMore(Boolean(data.hasMore));
    } catch {
      if (requestId !== courseRequestId.current) return;
      if (!append) {
        setCourseList([]);
        setCourseError(true);
      }
      setCourseHasMore(false);
    } finally {
      if (requestId === courseRequestId.current) {
        setCourseLoading(false);
        setCourseLoadingMore(false);
      }
    }
  }, [courseQuery]);

  const schQuery = useMemo(() => buildQuery({
    search: schSearch,
    sort: schSort,
    country: schCountry,
    state: schState,
    study_field: schStudyField,
    level: schLevel,
    limit: "6",
  }), [schSearch, schSort, schCountry, schState, schStudyField, schLevel]);

  const fetchScholarships = useCallback(async (page = 1, append = false) => {
    const requestId = ++schRequestId.current;
    if (append) setSchLoadingMore(true);
    else {
      setSchLoading(true);
      setSchError(false);
      setSchHasMore(false);
    }
    try {
      const qs = `${schQuery}${schQuery ? "&" : ""}page=${page}`;
      const res = await fetch(`/api/explore/scholarships?${qs}`);
      const data = await res.json();
      if (requestId !== schRequestId.current) return;
      if (!data.status) {
        if (!append) {
          setSchList([]);
          setSchError(true);
        }
        setSchHasMore(false);
        return;
      }
      const nextList: ScholarshipItem[] = data.list || [];
      setSchError(false);
      setSchList((current) => {
        if (!append || !current) return nextList;
        const seen = new Set(current.map((item) => item.id));
        return [...current, ...nextList.filter((item) => !seen.has(item.id))];
      });
      setSchPage(page);
      setSchHasMore(Boolean(data.hasMore));
    } catch {
      if (requestId !== schRequestId.current) return;
      if (!append) {
        setSchList([]);
        setSchError(true);
      }
      setSchHasMore(false);
    } finally {
      if (requestId === schRequestId.current) {
        setSchLoading(false);
        setSchLoadingMore(false);
      }
    }
  }, [schQuery]);

  useEffect(() => {
    if (type !== "university") return;
    setUniList(null);
    fetchUnis(1, false);
  }, [type, fetchUnis]);
  useEffect(() => {
    if (type !== "course") return;
    setCourseList(null);
    fetchCourses(1, false);
  }, [type, fetchCourses]);
  useEffect(() => {
    if (type !== "scholarship") return;
    setSchList(null);
    fetchScholarships(1, false);
  }, [type, fetchScholarships]);

  useEffect(() => {
    if (type !== "university" || !uniHasMore || uniLoading || uniLoadingMore) return;
    const node = uniLoadMoreRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          fetchUnis(uniPage + 1, true);
        }
      },
      { rootMargin: "280px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [type, uniHasMore, uniLoading, uniLoadingMore, uniPage, fetchUnis]);

  useEffect(() => {
    if (type !== "course" || !courseHasMore || courseLoading || courseLoadingMore) return;
    const node = courseLoadMoreRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          fetchCourses(coursePage + 1, true);
        }
      },
      { rootMargin: "280px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [type, courseHasMore, courseLoading, courseLoadingMore, coursePage, fetchCourses]);

  useEffect(() => {
    if (type !== "scholarship" || !schHasMore || schLoading || schLoadingMore) return;
    const node = schLoadMoreRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          fetchScholarships(schPage + 1, true);
        }
      },
      { rootMargin: "280px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [type, schHasMore, schLoading, schLoadingMore, schPage, fetchScholarships]);

  function resetUniFilters() {
    setUniSearch(""); setUniSort("1");
    setUniStudyField([]); setUniLevel([]);
    setUniScholarship([]); setUniCountry([]);
    setUniState([]);
  }

  function resetCourseFilters() {
    setCourseSearch(""); setCourseSort("1");
    setCourseStudyField([]); setCourseLevel([]);
    setCourseScholarship([]); setCourseFee([]);
    setCourseDuration([]); setCourseMonth([]);
    setCourseCountry([]); setCourseState([]);
  }

  function resetSchFilters() {
    setSchSearch(""); setSchSort("1");
    setSchCountry([]); setSchState([]);
    setSchStudyField([]); setSchLevel([]);
  }

  const studyFieldOpts = studyFields.map((sf) => ({
    value: String(sf.c_id),
    label: sf.c_name,
  }));
  const stateOpts = states.map((s) => ({
    value: String(s.state_id),
    label: s.state_name,
  }));

  return (
    <>
      <h1 className="explore-page-title">{t(type === "university" ? "uni" : type === "course" ? "courses" : "scholarships")}</h1>
      <div className="tab-content mb-20" id="pills-tabContent">

        {/* ---- University section ---- */}
        {type === "university" && (
        <div
          className="tab-pane fade show active text-white"
          id="pills-orders"
          role="region"
          aria-label={t("uni")}
        >
          <div className="col-12 d-flex flex-column flex-lg-row justify-content-between align-items-stretch gap-4 gap-lg-0">
            {/* Filter sidebar */}
            <div className="col-12 col-lg-3">
              <aside className="explore-filter-outer">
                <span className="explore-filter-heading">{t("filters")}</span>
                <FilterGroup title={t("courseInfo")}>
                  <FilterAccordion
                    id="uni_field" title={t("fieldOfStudy")}
                    open={!!openAcc["uni_field"]} onToggle={() => toggle("uni_field")}
                    name="study_field" options={studyFieldOpts}
                    checked={uniStudyField} onChange={setUniStudyField}
                  />
                  <FilterAccordion
                    id="uni_level" title={t("level")}
                    open={!!openAcc["uni_level"]} onToggle={() => toggle("uni_level")}
                    name="level" options={levelOptions}
                    checked={uniLevel} onChange={setUniLevel}
                  />
                  <FilterAccordion
                    id="uni_scholarship" title={t("scholarships")}
                    open={!!openAcc["uni_scholarship"]} onToggle={() => toggle("uni_scholarship")}
                    name="scholarship" options={scholarshipRanges}
                    checked={uniScholarship} onChange={setUniScholarship}
                  />
                </FilterGroup>
                <FilterGroup title={t("location")}>
                  <FilterAccordion
                    id="uni_country" title={t("country")}
                    open={!!openAcc["uni_country"]} onToggle={() => toggle("uni_country")}
                    name="country" options={countryOptions}
                    checked={uniCountry} onChange={setUniCountry}
                  />
                  <FilterAccordion
                    id="uni_state" title={t("state")}
                    open={!!openAcc["uni_state"]} onToggle={() => toggle("uni_state")}
                    name="state" options={stateOpts}
                    checked={uniState} onChange={setUniState}
                  />
                </FilterGroup>
                <div className="explore-filter-actions">
                  <button type="button" className="explore-filter-btn" onClick={resetUniFilters}>
                    {t("resetFilter")}
                  </button>
                </div>
              </aside>
            </div>

            {/* Results */}
            <div className="col-12 col-lg-9">
              <div className="ms-lg-10">
                <MobileFilterBar
                  onReset={resetUniFilters}
                  resetLabel={t("resetFilter")}
                  sections={[
                    { id: "uni_field", title: t("fieldOfStudy"), options: studyFieldOpts, checked: uniStudyField, onChange: setUniStudyField },
                    { id: "uni_level", title: t("level"), options: levelOptions, checked: uniLevel, onChange: setUniLevel },
                    { id: "uni_scholarship", title: t("scholarships"), options: scholarshipRanges, checked: uniScholarship, onChange: setUniScholarship },
                    { id: "uni_country", title: t("country"), options: countryOptions, checked: uniCountry, onChange: setUniCountry },
                    { id: "uni_state", title: t("state"), options: stateOpts, checked: uniState, onChange: setUniState },
                  ]}
                />
                <div className="col-12 row mx-auto explore-toolbar">
                  <div className="filter-width">
                    <div className="input-group input-group-solid explore-search-group col-6">
                      <span className="input-group-text explore-search-icon" id="uni-search-icon">
                        <SearchIcon />
                      </span>
                      <input
                        type="search"
                        name="search_uni"
                        className="form-control explore-search-uni"
                        placeholder={t("searchUni")}
                        aria-label={t("searchUni")}
                        aria-describedby="uni-search-icon"
                        value={uniSearch}
                        onChange={(e) => setUniSearch(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="explore-sort-wrap">
                    <CustomDropdown
                      name="sort-uni"
                      className="explore-sort sort-uni"
                      value={uniSort}
                      onChange={setUniSort}
                      options={[
                        { value: "1", label: t("exploreSortAtoZ") },
                        { value: "2", label: t("exploreSortZtoA") },
                      ]}
                    />
                  </div>
                </div>
                <div id="uni_list" aria-busy={uniLoading || uniLoadingMore} aria-live="polite">
                  {uniLoading || uniList === null ? (
                    <div className="col-12 row m-0" role="status" aria-label={t("loading")}>
                      {Array.from({ length: 6 }, (_, index) => (
                        <UniCardSkeleton key={index} />
                      ))}
                    </div>
                  ) : uniList.length === 0 ? (
                    <div className="col-12 row m-0">
                      <EmptyState msg={uniError ? t("networkError") : t("noUniversitiesFound")} />
                    </div>
                  ) : (
                    <>
                      <div className="col-12 row m-0">
                        {uniList.map((item) => (
                          <UniCard key={item.id} item={item} />
                        ))}
                        {uniLoadingMore && Array.from({ length: 2 }, (_, index) => (
                          <UniCardSkeleton key={`more-${index}`} />
                        ))}
                      </div>
                      {uniHasMore && <div ref={uniLoadMoreRef} className="explore-load-more" aria-hidden="true" />}
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        )}

        {/* ---- Course section ---- */}
        {type === "course" && (
        <div
          className="tab-pane fade show active text-white"
          id="pills-courses"
          role="region"
          aria-label={t("courses")}
        >
          <div className="col-12 d-flex flex-column flex-lg-row justify-content-between align-items-stretch gap-4 gap-lg-0">
            {/* Filter sidebar */}
            <div className="col-12 col-lg-3">
              <aside className="explore-filter-outer">
                <span className="explore-filter-heading">{t("filters")}</span>
                <FilterGroup title={t("courseInfo")}>
                  <FilterAccordion
                    id="c_field" title={t("fieldOfStudy")}
                    open={!!openAcc["c_field"]} onToggle={() => toggle("c_field")}
                    name="major_study_field" options={studyFieldOpts}
                    checked={courseStudyField} onChange={setCourseStudyField}
                  />
                  <FilterAccordion
                    id="c_level" title={t("level")}
                    open={!!openAcc["c_level"]} onToggle={() => toggle("c_level")}
                    name="course_level" options={levelOptions}
                    checked={courseLevel} onChange={setCourseLevel}
                  />
                  <FilterAccordion
                    id="c_scholarship" title={t("scholarships")}
                    open={!!openAcc["c_scholarship"]} onToggle={() => toggle("c_scholarship")}
                    name="course_scholarship" options={scholarshipRanges}
                    checked={courseScholarship} onChange={setCourseScholarship}
                  />
                </FilterGroup>
                <FilterGroup title={t("financialsTiming")}>
                  <FilterAccordion
                    id="c_fee" title={t("feeBudget")}
                    open={!!openAcc["c_fee"]} onToggle={() => toggle("c_fee")}
                    name="course_fee" options={feeRanges}
                    checked={courseFee} onChange={setCourseFee}
                  />
                  <FilterAccordion
                    id="c_duration" title={t("fullTimeDuration")}
                    open={!!openAcc["c_duration"]} onToggle={() => toggle("c_duration")}
                    name="course_duration" options={durationOptions}
                    checked={courseDuration} onChange={setCourseDuration}
                  />
                  <FilterAccordion
                    id="c_month" title={t("intakeMonth")}
                    open={!!openAcc["c_month"]} onToggle={() => toggle("c_month")}
                    name="course_month" options={monthOptions}
                    checked={courseMonth} onChange={setCourseMonth}
                  />
                </FilterGroup>
                <FilterGroup title={t("location")}>
                  <FilterAccordion
                    id="c_country" title={t("country")}
                    open={!!openAcc["c_country"]} onToggle={() => toggle("c_country")}
                    name="course_country" options={countryOptions}
                    checked={courseCountry} onChange={setCourseCountry}
                  />
                  <FilterAccordion
                    id="c_state" title={t("state")}
                    open={!!openAcc["c_state"]} onToggle={() => toggle("c_state")}
                    name="course_state" options={stateOpts}
                    checked={courseState} onChange={setCourseState}
                  />
                </FilterGroup>
                <div className="explore-filter-actions">
                  <button type="button" className="explore-filter-btn" onClick={resetCourseFilters}>
                    {t("resetFilter")}
                  </button>
                </div>
              </aside>
            </div>

            {/* Results */}
            <div className="col-12 col-lg-9">
              <div className="ms-lg-10">
                <MobileFilterBar
                  onReset={resetCourseFilters}
                  resetLabel={t("resetFilter")}
                  sections={[
                    { id: "c_field", title: t("fieldOfStudy"), options: studyFieldOpts, checked: courseStudyField, onChange: setCourseStudyField },
                    { id: "c_level", title: t("level"), options: levelOptions, checked: courseLevel, onChange: setCourseLevel },
                    { id: "c_scholarship", title: t("scholarships"), options: scholarshipRanges, checked: courseScholarship, onChange: setCourseScholarship },
                    { id: "c_fee", title: t("feeBudget"), options: feeRanges, checked: courseFee, onChange: setCourseFee },
                    { id: "c_duration", title: t("fullTimeDuration"), options: durationOptions, checked: courseDuration, onChange: setCourseDuration },
                    { id: "c_month", title: t("intakeMonth"), options: monthOptions, checked: courseMonth, onChange: setCourseMonth },
                    { id: "c_country", title: t("country"), options: countryOptions, checked: courseCountry, onChange: setCourseCountry },
                    { id: "c_state", title: t("state"), options: stateOpts, checked: courseState, onChange: setCourseState },
                  ]}
                />
                <div className="col-12 row mx-auto explore-toolbar">
                  <div className="filter-width">
                    <div className="input-group input-group-solid explore-search-group col-6">
                      <span className="input-group-text explore-search-icon" id="course-search-icon">
                        <SearchIcon />
                      </span>
                      <input
                        type="search"
                        name="course_search"
                        className="form-control explore-search-uni"
                        placeholder={t("searchCourses")}
                        aria-label={t("searchCourses")}
                        aria-describedby="course-search-icon"
                        value={courseSearch}
                        onChange={(e) => setCourseSearch(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="explore-sort-wrap">
                    <CustomDropdown
                      name="sort-courses"
                      className="explore-sort sort-courses"
                      value={courseSort}
                      onChange={setCourseSort}
                      options={[
                        { value: "1", label: t("sortLowestShort") },
                        { value: "2", label: t("sortHighestShort") },
                      ]}
                    />
                  </div>
                </div>
                <div id="course_list" aria-busy={courseLoading || courseLoadingMore} aria-live="polite">
                  {courseLoading || courseList === null ? (
                    <div className="col-12 row justify-content-between m-0" role="status" aria-label={t("loading")}>
                      {Array.from({ length: 6 }, (_, index) => (
                        <CourseCardSkeleton key={index} />
                      ))}
                    </div>
                  ) : courseList.length === 0 ? (
                    <div className="col-12 row justify-content-between m-0">
                      <EmptyState msg={courseError ? t("networkError") : t("noCoursesFound")} />
                    </div>
                  ) : (
                    <>
                      <div className="col-12 row justify-content-between m-0">
                        {courseList.map((item) => (
                          <CourseCard key={item.id} item={item} />
                        ))}
                        {courseLoadingMore && Array.from({ length: 2 }, (_, index) => (
                          <CourseCardSkeleton key={`more-${index}`} />
                        ))}
                      </div>
                      {courseHasMore && <div ref={courseLoadMoreRef} className="explore-load-more" aria-hidden="true" />}
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        )}

        {/* ---- Scholarship section ---- */}
        {type === "scholarship" && (
        <div
          className="tab-pane fade show active text-white"
          id="pills-scholarship"
          role="region"
          aria-label={t("scholarships")}
        >
          <div className="col-12 d-flex flex-column flex-lg-row justify-content-between align-items-stretch gap-4 gap-lg-0">
            {/* Filter sidebar */}
            <div className="col-12 col-lg-3">
              <aside className="explore-filter-outer">
                <span className="explore-filter-heading">{t("filters")}</span>
                <FilterGroup title={t("location")}>
                  <FilterAccordion
                    id="s_country" title={t("country")}
                    open={!!openAcc["s_country"]} onToggle={() => toggle("s_country")}
                    name="scholarship_country" options={countryOptions}
                    checked={schCountry} onChange={setSchCountry}
                  />
                  <FilterAccordion
                    id="s_state" title={t("state")}
                    open={!!openAcc["s_state"]} onToggle={() => toggle("s_state")}
                    name="scholarship_state" options={stateOpts}
                    checked={schState} onChange={setSchState}
                  />
                </FilterGroup>
                <FilterGroup title={t("courseInfo")}>
                  <FilterAccordion
                    id="s_field" title={t("fieldOfStudy")}
                    open={!!openAcc["s_field"]} onToggle={() => toggle("s_field")}
                    name="scholarship_study_field"
                    options={scholarshipFields.map((sf) => ({ value: String(sf.c_id), label: sf.c_name }))}
                    checked={schStudyField} onChange={setSchStudyField}
                  />
                  <FilterAccordion
                    id="s_level" title={t("level")}
                    open={!!openAcc["s_level"]} onToggle={() => toggle("s_level")}
                    name="scholarship_level" options={levelOptions}
                    checked={schLevel} onChange={setSchLevel}
                  />
                </FilterGroup>
                <div className="explore-filter-actions">
                  <button type="button" className="explore-filter-btn" onClick={resetSchFilters}>
                    {t("resetFilter")}
                  </button>
                </div>
              </aside>
            </div>

            {/* Results */}
            <div className="col-12 col-lg-9">
              <div className="ms-lg-10">
                <MobileFilterBar
                  onReset={resetSchFilters}
                  resetLabel={t("resetFilter")}
                  sections={[
                    { id: "s_field", title: t("fieldOfStudy"), options: scholarshipFields.map((sf) => ({ value: String(sf.c_id), label: sf.c_name })), checked: schStudyField, onChange: setSchStudyField },
                    { id: "s_level", title: t("level"), options: levelOptions, checked: schLevel, onChange: setSchLevel },
                    { id: "s_country", title: t("country"), options: countryOptions, checked: schCountry, onChange: setSchCountry },
                    { id: "s_state", title: t("state"), options: stateOpts, checked: schState, onChange: setSchState },
                  ]}
                />
                <div className="col-12 row mx-auto explore-toolbar">
                  <div className="filter-width">
                    <div className="input-group input-group-solid explore-search-group col-6">
                      <span className="input-group-text explore-search-icon" id="sch-search-icon">
                        <SearchIcon />
                      </span>
                      <input
                        type="search"
                        name="search_scholarship"
                        className="form-control explore-search-uni"
                        placeholder={t("searchScholarship")}
                        aria-label={t("searchScholarship")}
                        aria-describedby="sch-search-icon"
                        value={schSearch}
                        onChange={(e) => setSchSearch(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="explore-sort-wrap">
                    <CustomDropdown
                      name="sort-scholarship"
                      className="explore-sort sort-scholarship"
                      value={schSort}
                      onChange={setSchSort}
                      options={[
                        { value: "1", label: t("schSortHighPct") },
                        { value: "2", label: t("schSortLowPct") },
                        { value: "3", label: t("schSortHighAmt") },
                        { value: "4", label: t("schSortLowAmt") },
                      ]}
                    />
                  </div>
                </div>
                <div id="scholarship_list" aria-busy={schLoading || schLoadingMore} aria-live="polite">
                  {schLoading || schList === null ? (
                    <div className="col-12 row justify-content-between m-0" role="status" aria-label={t("loading")}>
                      {Array.from({ length: 6 }, (_, index) => (
                        <ScholarshipCardSkeleton key={index} />
                      ))}
                    </div>
                  ) : schList.length === 0 ? (
                    <div className="col-12 row justify-content-between m-0">
                      <EmptyState msg={schError ? t("networkError") : t("noScholarshipsFound")} />
                    </div>
                  ) : (
                    <>
                      <div className="col-12 row justify-content-between m-0">
                        {schList.map((item) => (
                          <ScholarshipCard key={item.id} item={item} />
                        ))}
                        {schLoadingMore && Array.from({ length: 2 }, (_, index) => (
                          <ScholarshipCardSkeleton key={`more-${index}`} />
                        ))}
                      </div>
                      {schHasMore && <div ref={schLoadMoreRef} className="explore-load-more" aria-hidden="true" />}
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
        )}
      </div>
    </>
  );
}
