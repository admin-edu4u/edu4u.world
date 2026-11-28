"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { formatMoney } from "@/lib/money";
import { useT } from "@/components/LocaleProvider";
import { translateCourseFeeLabel } from "@/lib/courseFeeLabels";
import type { RecommendedCourseRow } from "@/lib/pathwayRecommendedCourses";
import { ptptnCourseFeePreview, ptptnStudyMode } from "@/lib/pathwayPtptn";
import {
  loadPathwayMatchInput,
  loadPathwayMatchResults,
  savePathwayMatchResults,
  type PathwayMatchInput,
  type PathwayMatchResultCard,
} from "@/lib/pathwayQuizStorage";

import {
  PathwayUnlockCard,
  pathwayUnlockCardStyles,
} from "@/components/pathway/PathwayUnlockCard";
import { ConsultCounsellorModal } from "@/components/counsellor/ConsultCounsellorModal";
import type { Qualification } from "@/components/counsellor/CounsellorRequestForm";

function openSignupModal() {
  window.dispatchEvent(new CustomEvent("edu4u:open-modal", { detail: { kind: "signup" } }));
}

function normalizeCharacterAvatar(url: string): string {
  if (!url) return "";
  if (url.includes("/images/characters/")) return url;
  const filename = url.split("/").pop() ?? "";
  if (/^character-(male|female)-/.test(filename)) {
    return `https://edu4u.world/images/characters/${filename}`;
  }
  return url;
}

function normalizeMatchCards(cards: PathwayMatchResultCard[]): PathwayMatchResultCard[] {
  return cards.map((c) => ({ ...c, avatar: normalizeCharacterAvatar(c.avatar) }));
}

/** Display order: 2nd, 1st, 3rd (matches legacy layout). */
const DISPLAY_SLOTS = [
  { dataIndex: 1, rank: 2 },
  { dataIndex: 0, rank: 1 },
  { dataIndex: 2, rank: 3 },
] as const;

export default function CharactersClient({ qualifications }: { qualifications: Qualification[] }) {
  const t = useT();
  const [topThree, setTopThree] = useState<PathwayMatchResultCard[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [courses, setCourses] = useState<RecommendedCourseRow[]>([]);
  const [loadedCharacterId, setLoadedCharacterId] = useState<number>();
  const [courseStats, setCourseStats] = useState({ courses: 0, universities: 0 });
  const [counsellorOpen, setCounsellorOpen] = useState(false);
  const [prefs, setPrefs] = useState<PathwayMatchInput | null>(() =>
    typeof window === "undefined" ? null : loadPathwayMatchInput(),
  );

  const fetchMatches = useCallback(async (signal: AbortSignal) => {
    setLoading(true);
    setLoadError("");
    const input = loadPathwayMatchInput();
    setPrefs(input);
    const cached = loadPathwayMatchResults();
    if (cached && cached.length > 0) {
      setTopThree(normalizeMatchCards(cached));
      setLoading(false);
      return;
    }

    if (!input) {
      setTopThree([]);
      setLoading(false);
      return;
    }

    try {
      const res = await fetch("/api/pathway360/match", {
        method: "POST",
        signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ describe: input.describe, interest: input.interest, gender: input.gender }),
      });
      const data = (await res.json()) as { status: boolean; cards?: PathwayMatchResultCard[]; msg?: string };
      if (signal.aborted) return;
      if (!res.ok || !data.status) {
        setLoadError(data.msg ?? t("somethingWentWrong"));
        setTopThree([]);
        return;
      }
      const cards = normalizeMatchCards(data.cards ?? []);
      setTopThree(cards);
      if (cards.length > 0) {
        savePathwayMatchResults(cards);
      } else {
        setLoadError(t("pathwayMatchEmpty"));
      }
    } catch {
      if (signal.aborted) return;
      setLoadError(t("networkError"));
      setTopThree([]);
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    const request = new AbortController();
    queueMicrotask(() => {
      if (!request.signal.aborted) void fetchMatches(request.signal);
    });
    return () => request.abort();
  }, [fetchMatches]);

  useEffect(() => {
    document.body.classList.add("characters-page-body");
    return () => document.body.classList.remove("characters-page-body");
  }, []);

  const loadCoursesForCharacter = useCallback(
    async (characterId: number, signal: AbortSignal) => {
      setLoadedCharacterId(undefined);
      try {
        const res = await fetch("/api/pathway360/recommended-courses", {
          method: "POST",
          signal,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            characterId,
            studyLevel: prefs?.studyLevel,
            budget: prefs?.budget,
            income: prefs?.income,
            malaysian: prefs?.malaysian,
            uniType: prefs?.uniType,
            studyPlan: prefs?.studyPlan,
            states: prefs?.states,
            country: prefs?.country,
          }),
        });
        const data = (await res.json()) as {
          status: boolean;
          list?: RecommendedCourseRow[];
          ttl_course?: number;
          ttl_uni?: number;
        };
        if (signal.aborted) return;
        if (data.status && data.list) {
          setCourses(data.list);
          setCourseStats({
            courses: data.ttl_course ?? data.list.length,
            universities: data.ttl_uni ?? 0,
          });
        } else {
          setCourses([]);
          setCourseStats({ courses: 0, universities: 0 });
        }
      } catch {
        if (signal.aborted) return;
        setCourses([]);
        setCourseStats({ courses: 0, universities: 0 });
      } finally {
        if (!signal.aborted) setLoadedCharacterId(characterId);
      }
    },
    [prefs],
  );

  const active = topThree[activeIndex];
  const activeId = active?.id;
  const coursesLoading = activeId != null && activeId !== loadedCharacterId;

  useEffect(() => {
    if (!activeId) return;
    const request = new AbortController();
    queueMicrotask(() => {
      if (!request.signal.aborted) void loadCoursesForCharacter(activeId, request.signal);
    });
    return () => request.abort();
  }, [activeId, loadCoursesForCharacter]);

  function selectCharacter(dataIndex: number) {
    setActiveIndex(dataIndex);
  }

  return (
    <div className="characters-page-root">
      <style>{`
        body.characters-page-body { background-color: #0D2227 !important; }
        .characters-page-root {
          background-color: #0D2227;
          flex: 1;
          width: 100%;
          min-height: 100vh;
        }
        .characters-page { padding-top: 80px; padding-bottom: 80px; }
        .result-character { font-size: 36px; font-weight: 700; color: #fff; margin-top: 48px; }
        .result-character-desc { font-size: 16px; color: #9aa8ab; margin-top: 12px; }
        ${pathwayUnlockCardStyles}
        .character-detail-panel { margin-top: 48px; }
        .character-result-desc {
          font-size: 15px;
          color: #b8c4c7;
          max-width: 720px;
          margin: 0 auto;
          line-height: 1.65;
          text-align: center;
        }
        .stats-row {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 16px;
          margin-top: 32px;
          max-width: 720px;
          margin-left: auto;
          margin-right: auto;
          width: 100%;
        }
        .character-result-div {
          background: rgba(255,255,255,0.06);
          border: 1px solid rgba(255,255,255,0.12);
          border-radius: 12px;
          padding: 20px 12px;
          min-width: 0;
          width: 100%;
          text-align: center;
          box-sizing: border-box;
        }
        .characters-page-root .character-result-div-ttl { font-size: 22px; font-weight: 700; color: #fff !important; }
        .characters-page-root .character-result-div-ttl-salary { color: #c8a86a !important; }
        .characters-page-root .character-result-div-ttl-desc { font-size: 12px; color: #9aa8ab !important; margin-top: 8px; }
        .action-btns {
          margin-top: 32px;
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 12px;
          max-width: 840px;
          margin-left: auto;
          margin-right: auto;
          width: 100%;
        }
        .action-btn-link { display: block; min-width: 0; text-decoration: none; }
        .characters-page-root .action-btns .retake-test-btn,
        .characters-page-root .action-btns .talk-to-counsellor-btn {
          width: 100%;
          white-space: normal !important;
          height: auto !important;
          min-height: 48px !important;
          max-height: none !important;
          padding-top: 12px !important;
          padding-bottom: 12px !important;
        }
        @media (max-width: 767px) {
          .action-btns { grid-template-columns: 1fr; }
        }
        .characters-loading { color: #9aa8ab; margin-top: 80px; font-size: 16px; }
        .characters-page-root .personality-title-2 {
          font-size: 22px;
          font-weight: 700;
          color: #fff !important;
          margin-top: 56px;
          margin-bottom: 20px;
          text-align: center;
        }
        .pathway-course-list { margin-top: 8px; display: flex; flex-direction: column; gap: 14px; }
        .pathway-course-row {
          display: grid;
          grid-template-columns: minmax(0, 1.15fr) minmax(240px, 0.85fr);
          gap: 20px 28px;
          padding: 22px 22px 22px 20px;
          border-radius: 16px;
          border: 1px solid rgba(255,255,255,0.1);
          background: rgba(255,255,255,0.05);
          text-align: left;
        }
        .pathway-course-row-programme {
          display: grid;
          grid-template-columns: 64px minmax(0, 1fr);
          gap: 14px 16px;
          align-content: start;
        }
        .pathway-course-row-logo {
          width: 64px;
          height: 64px;
          border-radius: 12px;
          object-fit: contain;
          background: #fff;
          flex-shrink: 0;
          grid-row: 1 / span 2;
        }
        .pathway-course-row-copy { min-width: 0; }
        .pathway-course-row-title {
          font-size: 18px;
          font-weight: 650;
          line-height: 1.25;
          color: #fff;
          letter-spacing: -0.01em;
        }
        .pathway-course-row-uni {
          margin-top: 6px;
          font-size: 13px;
          line-height: 1.35;
          color: #9aa8ab;
        }
        .pathway-course-row-meta {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, max-content));
          gap: 10px 28px;
          margin-top: 16px;
          grid-column: 1 / -1;
        }
        .pathway-course-fact {
          display: grid;
          gap: 4px;
        }
        .pathway-course-fact-label {
          font-size: 11px;
          font-weight: 500;
          letter-spacing: 0.02em;
          color: #7f8f93;
        }
        .pathway-course-fact-value {
          font-size: 14px;
          font-weight: 600;
          color: #e8efef;
        }
        .pathway-course-row-actions {
          grid-column: 1 / -1;
          margin-top: 4px;
        }
        .pathway-course-apply {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          min-height: 42px;
          padding: 10px 22px;
          border-radius: 999px;
          border: 0;
          background: var(--edu-white);
          color: #0d2227;
          font-size: 14px;
          font-weight: 650;
          text-decoration: none;
          transition: background 160ms ease, transform 120ms ease;
        }
        .pathway-course-apply:hover { background: #f0f3f3; color: #0d2227; }
        .pathway-course-apply:active { transform: scale(0.98); }
        .pathway-course-row-fee {
          min-width: 0;
          padding: 16px 16px 14px;
          border-radius: 12px;
          background: rgba(0,0,0,0.22);
          border: 1px solid rgba(255,255,255,0.06);
        }
        .pathway-course-row-fee-heading {
          margin: 0 0 10px;
          font-size: 11px;
          font-weight: 600;
          letter-spacing: 0.02em;
          color: #9aa8ab;
        }
        .pathway-course-row-price { font-size: 20px; font-weight: 700; color: #fff; }
        .pathway-course-row-price-label { font-size: 12px; color: #9aa8ab; margin-top: 4px; }
        .pathway-course-fees {
          display: grid;
          gap: 0;
          margin: 0;
        }
        .pathway-course-fees > div {
          display: grid;
          grid-template-columns: minmax(0, 1fr) auto;
          align-items: baseline;
          gap: 8px 14px;
          padding: 7px 0;
        }
        .pathway-course-fees > div + div {
          border-top: 1px solid rgba(255,255,255,0.07);
        }
        .pathway-course-fees dt {
          margin: 0;
          font-size: 12px;
          font-weight: 500;
          color: #9aa8ab;
        }
        .pathway-course-fees dd {
          margin: 0;
          font-size: 13px;
          font-weight: 600;
          color: #f3f6f6;
          font-variant-numeric: tabular-nums;
          text-align: right;
        }
        .pathway-course-fees .pathway-course-fee-saving dd { color: var(--edu-white); }
        .pathway-course-fees .pathway-course-fee-total {
          margin-top: 2px;
          padding-top: 12px;
          border-top: 1px solid rgba(255,255,255,0.14) !important;
        }
        .pathway-course-fees .pathway-course-fee-total dt {
          color: #fff;
          font-size: 13px;
          font-weight: 650;
        }
        .pathway-course-fees .pathway-course-fee-total dd {
          display: inline-flex;
          align-items: baseline;
          justify-content: flex-end;
          flex-wrap: wrap;
          gap: 8px;
          font-size: 18px;
          font-weight: 700;
          letter-spacing: -0.02em;
        }
        .pathway-course-fee-original {
          color: #7f8f93;
          font-size: 12px;
          font-weight: 400;
          text-decoration: line-through;
        }
        .pathway-course-fees .pathway-course-fee-total.is-discounted .pathway-course-fee-net {
          color: var(--edu-danger);
        }
        .pathway-course-fees .pathway-course-ptptn {
          margin-top: 8px;
          padding: 10px 12px;
          border: 0 !important;
          border-radius: 10px;
          background: rgba(255,255,255,0.1);
        }
        .pathway-course-fees .pathway-course-ptptn dt {
          color: rgba(255,255,255,0.72);
          font-weight: 600;
        }
        .pathway-course-fees .pathway-course-ptptn dd {
          color: var(--edu-white);
          font-size: 14px;
          font-weight: 700;
        }
        .pathway-course-ptptn-unit {
          display: block;
          margin-top: 2px;
          font-size: 11px;
          font-weight: 500;
          color: rgba(255,255,255,0.55);
        }
        @media (max-width: 900px) {
          .pathway-course-row {
            grid-template-columns: 1fr;
            gap: 18px;
          }
        }
        @media (max-width: 767px) {
          .result-character { font-size: 24px; }
          .pathway-course-row { padding: 18px; }
          .pathway-course-row-programme { grid-template-columns: 56px minmax(0, 1fr); gap: 12px; }
          .pathway-course-row-logo { width: 56px; height: 56px; border-radius: 10px; }
          .pathway-course-row-title { font-size: 16px; }
          .pathway-course-row-meta { gap: 10px 20px; }
          .pathway-course-apply { width: 100%; }
        }
      `}</style>

      <div className="characters-page mw-1200 mx-auto px-3">
        <div className="text-center">
          {loading ? (
            <p className="characters-loading">{t("analyseProfile")}…</p>
          ) : (
            <>
              <span className="d-block result-character">
                {topThree.length > 0
                  ? `${topThree.length} ${t("charactersUnlocked")}`
                  : t("yourCharacters")}
              </span>
              <span className="d-block result-character-desc">
                {topThree.length > 0 ? t("resonateMost") : t("takeQuizDiscover")}
              </span>

              {loadError && (
                <p className="mt-4" style={{ color: "#f87171" }}>
                  {loadError}
                </p>
              )}

              {topThree.length === 0 && !loadError && !loading && prefs ? (
                <p className="mt-4 result-character-desc">{t("pathwayMatchRetry")}</p>
              ) : null}

              {topThree.length === 0 && !prefs ? (
                <EmptyState t={t} />
              ) : null}
              {topThree.length > 0 ? (
                <>
                  <div className="character-cards-row">
                    {DISPLAY_SLOTS.map((slot) => {
                      const card = topThree[slot.dataIndex];
                      if (!card) return null;
                      const isActive = activeIndex === slot.dataIndex;
                      const rank = slot.rank as 1 | 2 | 3;
                      return (
                        <PathwayUnlockCard
                          key={card.id}
                          name={card.name}
                          avatarSrc={normalizeCharacterAvatar(card.avatar)}
                          percentage={card.percentage}
                          rank={rank}
                          isActive={isActive}
                          matchRateLabel={t("matchRate")}
                          onSelect={() => selectCharacter(slot.dataIndex)}
                        />
                      );
                    })}
                  </div>

                  {active && (
                    <div className="character-detail-panel">
                      <p className="character-result-desc">{active.desc}</p>
                      <div className="stats-row">
                        <div className="character-result-div">
                          <span className="d-block character-result-div-ttl">
                            {coursesLoading
                              ? "…"
                              : courseStats.courses}
                          </span>
                          <span className="d-block character-result-div-ttl-desc">{t("numOfCourse")}</span>
                        </div>
                        <div className="character-result-div">
                          <span className="d-block character-result-div-ttl">
                            {coursesLoading
                              ? "…"
                              : courseStats.universities}
                          </span>
                          <span className="d-block character-result-div-ttl-desc">{t("numOfUniversities")}</span>
                        </div>
                        <div className="character-result-div">
                          <span className="d-block character-result-div-ttl character-result-div-ttl-salary">
                            {formatMoney(active.avg_salary)}
                          </span>
                          <span className="d-block character-result-div-ttl-desc">{t("avgSalaryLabel")}</span>
                        </div>
                      </div>

                      <div className="action-btns">
                        <button
                          type="button"
                          className="retake-test-btn save-profile-btn"
                          onClick={openSignupModal}
                        >
                          {t("saveMyProfile")}
                        </button>
                        <button
                          type="button"
                          className="talk-to-counsellor-btn"
                          onClick={() => setCounsellorOpen(true)}
                        >
                          {t("talkToCounsellor")}
                        </button>
                        <Link href="/personality" className="action-btn-link">
                          <button type="button" className="talk-to-counsellor-btn">
                            {t("retakeTest")}
                          </button>
                        </Link>
                      </div>
                    </div>
                  )}

                  {active && (
                    <>
                      <h2 className="personality-title-2">{t("fieldOfStudyChoice")}</h2>
                      {coursesLoading ? (
                        <p className="result-character-desc">{t("loadingCourses")}</p>
                      ) : courses.length === 0 ? (
                        <p className="result-character-desc">{t("noRecCoursesForCharacter")}</p>
                      ) : (
                        <div className="pathway-course-list">
                          {courses.map((course) => (
                            <PathwayCourseListRow key={course.id} course={course} t={t} />
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </>
              ) : null}
            </>
          )}
        </div>
      </div>

      <ConsultCounsellorModal
        open={counsellorOpen}
        onClose={() => setCounsellorOpen(false)}
        qualifications={qualifications}
        courseId={courses[0]?.id ?? null}
        pathwayCharacterName={topThree[activeIndex]?.name}
        defaultPreferredCourse={courses[0]?.name ?? topThree[activeIndex]?.name ?? ""}
      />
    </div>
  );
}

function EmptyState({ t }: { t: (key: string) => string }) {
  return (
    <div style={{ marginTop: 48 }}>
      <Link href="/personality">
        <button type="button" className="retake-test-btn">
          {t("takeTheQuiz")}
        </button>
      </Link>
    </div>
  );
}

function pathwayMaxPtptn(course: RecommendedCourseRow) {
  const mode = ptptnStudyMode(course.ptptn.title, course.duration);
  const preview = ptptnCourseFeePreview(course.ptptn, mode);
  if (preview.status === "fullTime") return preview.annual[0];
  if (preview.status === "ceiling" && "amount" in preview) return preview.amount;
  return null;
}

function PathwayCourseListRow({
  course,
  t,
}: {
  course: RecommendedCourseRow;
  t: (key: string, fallback?: string) => string;
}) {
  const discount = Math.max(0, course.scholarshipDiscount || 0);
  const gross = course.grossTotal > 0 ? course.grossTotal : course.amount;
  const net = course.netTotal > 0 || discount > 0 ? course.netTotal : gross;
  const maxPtptn = pathwayMaxPtptn(course);
  const showLines = course.amount > 0 || (course.fees?.length ?? 0) > 0 || discount > 0;

  return (
    <article className="pathway-course-row">
      <div className="pathway-course-row-programme">
        {course.uni_logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="pathway-course-row-logo" src={course.uni_logo} alt="" />
        ) : (
          <div className="pathway-course-row-logo" aria-hidden />
        )}
        <div className="pathway-course-row-copy">
          <div className="pathway-course-row-title">{course.name}</div>
          <div className="pathway-course-row-uni">{course.uni_name}</div>
        </div>
        <div className="pathway-course-row-meta">
          <div className="pathway-course-fact">
            <span className="pathway-course-fact-label">{t("durationLabel")}</span>
            <span className="pathway-course-fact-value">{course.duration}</span>
          </div>
          <div className="pathway-course-fact">
            <span className="pathway-course-fact-label">{t("intake")}</span>
            <span className="pathway-course-fact-value">{course.intake || "—"}</span>
          </div>
        </div>
        <div className="pathway-course-row-actions">
          <Link href={`/course-application/${course.url_code}`} className="pathway-course-apply">
            {t("apply")}
          </Link>
        </div>
      </div>
      <div className="pathway-course-row-fee">
        <p className="pathway-course-row-fee-heading">{t("courseFeesAndFunding")}</p>
        {showLines ? (
          <dl className="pathway-course-fees">
            {course.amount > 0 && (
              <div>
                <dt>{t("courseFeeLabel")}</dt>
                <dd>{formatMoney(course.amount)}</dd>
              </div>
            )}
            {(course.fees ?? []).map((fee) => (
              <div key={`${fee.name}-${fee.amount}`}>
                <dt>{translateCourseFeeLabel(fee.name, t)}</dt>
                <dd>{formatMoney(fee.amount)}</dd>
              </div>
            ))}
            {discount > 0 && (
              <div className="pathway-course-fee-saving">
                <dt>{t("courseScholarshipUpTo")}</dt>
                <dd>−{formatMoney(discount)}</dd>
              </div>
            )}
            {gross > 0 && (
              <div className={`pathway-course-fee-total${discount > 0 ? " is-discounted" : ""}`}>
                <dt>{t("courseEstimatedNet")}</dt>
                <dd>
                  {discount > 0 && <span className="pathway-course-fee-original">{formatMoney(gross)}</span>}
                  <span className="pathway-course-fee-net">{formatMoney(net)}</span>
                </dd>
              </div>
            )}
            {maxPtptn != null && (
              <div className="pathway-course-ptptn">
                <dt>{t("ptptnFeeGuestMaximum")}</dt>
                <dd>
                  {formatMoney(maxPtptn)}
                  <span className="pathway-course-ptptn-unit">{t("ptptnPerYear")}</span>
                </dd>
              </div>
            )}
          </dl>
        ) : (
          <>
            <div className="pathway-course-row-price">{course.ttl_fees}</div>
            <div className="pathway-course-row-price-label">{t("totalFeeLabel")}</div>
          </>
        )}
      </div>
    </article>
  );
}
