"use client";

import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import Link from "next/link";
import { formatMoney } from "@/lib/money";
import { useT } from "@/components/LocaleProvider";
import { useMemberAuth } from "@/components/MemberAuthProvider";
import { translateCourseFeeLabel } from "@/lib/courseFeeLabels";
import type { RecommendedCourseRow } from "@/lib/pathwayRecommendedCourses";
import {
  estimatePtptn,
  ptptnCourseFeePreview,
  ptptnEntryCheck,
  ptptnIncomeTier,
  ptptnStudyMode,
} from "@/lib/pathwayPtptn";
import {
  loadPathwayMatchInput,
  loadPathwayMatchResults,
  savePathwayMatchResults,
  type PathwayMatchInput,
  type PathwayMatchResultCard,
} from "@/lib/pathwayQuizStorage";
import { persistPathwayProfile, setPathwayPendingAuth } from "@/lib/pathwayPersistClient";

import {
  PathwayUnlockCard,
  pathwayUnlockCardStyles,
} from "@/components/pathway/PathwayUnlockCard";
import { ConsultCounsellorModal } from "@/components/counsellor/ConsultCounsellorModal";
import type { Qualification } from "@/components/counsellor/CounsellorRequestForm";

function openSignupModal() {
  window.dispatchEvent(new CustomEvent("edu4u:open-modal", { detail: { kind: "signup" } }));
}

function isLegacyHashedCharacterFile(filename: string): boolean {
  return /^character-(male|female)-[a-f0-9]{10,}\.(jpe?g|png|webp)$/i.test(filename);
}

/** Resolve character avatars without rewriting working absolute URLs (e.g. Supabase). */
function normalizeCharacterAvatar(url: string): string {
  if (!url) return "";
  const filename = (url.split("/").pop() ?? "").split("?")[0];

  // New slug avatars ship in public/images/characters; old hashed files stay on the CDN.
  if (filename && /^character-(male|female)-/i.test(filename) && !isLegacyHashedCharacterFile(filename)) {
    return `/images/characters/${filename}`;
  }

  if (url.startsWith("http://") || url.startsWith("https://") || url.startsWith("/")) {
    return url;
  }
  if (url.includes("/images/characters/")) return url.startsWith("/") ? url : `/${url}`;
  if (/^character-(male|female)-/i.test(filename)) {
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
  const { member } = useMemberAuth();
  const autoSavedRef = useRef(false);
  const cardsRowRef = useRef<HTMLDivElement>(null);
  const didCenterRankOneRef = useRef(false);
  const selectionSourceRef = useRef<"init" | "click" | "scroll">("init");
  const [topThree, setTopThree] = useState<PathwayMatchResultCard[]>([]);
  /** dataIndex into topThree; 0 is always the #1 match. */
  const [activeIndex, setActiveIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [courses, setCourses] = useState<RecommendedCourseRow[]>([]);
  const [coursesSuggested, setCoursesSuggested] = useState(false);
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
    if (!member?.userId || loading || topThree.length === 0 || autoSavedRef.current) return;
    autoSavedRef.current = true;
    void persistPathwayProfile().catch(() => {
      autoSavedRef.current = false;
    });
  }, [member?.userId, loading, topThree.length]);

  useEffect(() => {
    document.body.classList.add("characters-page-body");
    return () => document.body.classList.remove("characters-page-body");
  }, []);

  const loadCoursesForCharacter = useCallback(
    async (characterId: number, signal: AbortSignal) => {
      setLoadedCharacterId(undefined);
      setCoursesSuggested(false);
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
            joiningDate: prefs?.joiningDate,
            studyPlan: prefs?.studyPlan,
            states: prefs?.states,
            country: prefs?.country,
            levelId: prefs?.ptptn?.levelId,
            gradeIds: prefs?.ptptn?.gradeIds,
            cgpa: prefs?.ptptn?.cgpa,
          }),
        });
        const data = (await res.json()) as {
          status: boolean;
          list?: RecommendedCourseRow[];
          suggested?: boolean;
          ttl_course?: number;
          ttl_uni?: number;
        };
        if (signal.aborted) return;
        if (data.status && data.list) {
          setCourses(data.list);
          setCoursesSuggested(Boolean(data.suggested));
          setCourseStats({
            courses: data.ttl_course ?? data.list.length,
            universities: data.ttl_uni ?? 0,
          });
        } else {
          setCourses([]);
          setCoursesSuggested(false);
          setCourseStats({ courses: 0, universities: 0 });
        }
      } catch {
        if (signal.aborted) return;
        setCourses([]);
        setCoursesSuggested(false);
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
    selectionSourceRef.current = "click";
    setActiveIndex(dataIndex);
  }

  function centerCardInRow(card: HTMLElement, behavior: ScrollBehavior) {
    const row = cardsRowRef.current;
    if (!row) return;
    const left = card.offsetLeft - (row.clientWidth - card.offsetWidth) / 2;
    row.scrollTo({ left: Math.max(0, left), behavior });
  }

  useEffect(() => {
    if (topThree.length === 0) {
      didCenterRankOneRef.current = false;
      selectionSourceRef.current = "init";
      return;
    }
    // Default selection is always the #1 character (dataIndex 0).
    setActiveIndex((current) => (current >= topThree.length ? 0 : current));

    // Swipe already moved the card into place; do not re-scroll and fight the gesture.
    if (selectionSourceRef.current === "scroll") {
      selectionSourceRef.current = "click";
      return;
    }

    const row = cardsRowRef.current;
    if (!row) return;

    const centerActive = (behavior: ScrollBehavior) => {
      const activeCard = row.querySelector<HTMLElement>(".pathway-unlock-card.is-active");
      if (!activeCard) return false;
      centerCardInRow(activeCard, behavior);
      return true;
    };

    const instant = !didCenterRankOneRef.current;
    let cancelled = false;
    const frame = window.requestAnimationFrame(() => {
      if (cancelled) return;
      if (centerActive(instant ? "auto" : "smooth")) {
        didCenterRankOneRef.current = true;
      }
    });
    // Second pass after layout/fonts settle so #1 stays centered on first paint.
    const retry = window.setTimeout(() => {
      if (!cancelled) centerActive(instant ? "auto" : "smooth");
    }, instant ? 80 : 0);

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
      window.clearTimeout(retry);
    };
  }, [activeIndex, topThree.length]);

  // After a swipe settles, select whichever card is centered.
  useEffect(() => {
    const row = cardsRowRef.current;
    if (!row || topThree.length === 0) return;

    let scrollEndTimer = 0;
    const syncActiveFromScroll = () => {
      const cards = Array.from(row.querySelectorAll<HTMLElement>(".pathway-unlock-card"));
      if (cards.length === 0) return;
      const rowCenter = row.scrollLeft + row.clientWidth / 2;
      let bestSlot = 0;
      let bestDist = Number.POSITIVE_INFINITY;
      cards.forEach((card, slotIndex) => {
        const cardCenter = card.offsetLeft + card.offsetWidth / 2;
        const dist = Math.abs(cardCenter - rowCenter);
        if (dist < bestDist) {
          bestDist = dist;
          bestSlot = slotIndex;
        }
      });
      const nextIndex = DISPLAY_SLOTS[bestSlot]?.dataIndex;
      if (nextIndex === undefined) return;
      setActiveIndex((current) => {
        if (current === nextIndex) return current;
        selectionSourceRef.current = "scroll";
        return nextIndex;
      });
    };

    const onScroll = () => {
      window.clearTimeout(scrollEndTimer);
      scrollEndTimer = window.setTimeout(syncActiveFromScroll, 60);
    };

    row.addEventListener("scroll", onScroll, { passive: true });
    row.addEventListener("scrollend", syncActiveFromScroll);
    return () => {
      window.clearTimeout(scrollEndTimer);
      row.removeEventListener("scroll", onScroll);
      row.removeEventListener("scrollend", syncActiveFromScroll);
    };
  }, [topThree.length]);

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
          padding: 0 8px;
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
          display: flex;
          flex-wrap: wrap;
          justify-content: center;
          align-items: center;
          gap: 12px;
          width: 100%;
        }
        .action-btn-link { display: block; min-width: 0; text-decoration: none; }
        .characters-page-root .action-btns .retake-test-btn,
        .characters-page-root .action-btns .talk-to-counsellor-btn {
          min-width: 180px;
          white-space: normal !important;
          height: auto !important;
          min-height: 48px !important;
          max-height: none !important;
          padding-top: 12px !important;
          padding-bottom: 12px !important;
        }
        .characters-page-root .action-btns .talk-to-counsellor-btn {
          background: #fff !important;
          color: #0f2a2e !important;
          box-shadow: inset 0 0 0 1px #fff !important;
        }
        .characters-page-root .action-btns .talk-to-counsellor-btn:hover {
          background: #f3f6f6 !important;
          color: #0f2a2e !important;
        }
        .characters-page-root .action-btns .retake-test-btn {
          background: transparent !important;
          color: #fff !important;
          box-shadow: inset 0 0 0 1px #fff !important;
        }
        .characters-page-root .action-btns .retake-test-btn:hover {
          background: #fff !important;
          color: #0f2a2e !important;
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
        .pathway-course-suggested-note {
          margin: 0 auto 14px;
          max-width: 46rem;
          text-align: center;
          color: #b7c4c7;
        }
        .pathway-course-list { margin-top: 8px; display: flex; flex-direction: column; gap: 14px; }
        .pathway-course-locked {
          position: relative;
          display: flex;
          flex-direction: column;
          gap: 14px;
          border-radius: 16px;
          overflow: hidden;
        }
        .pathway-course-locked-stack {
          filter: blur(7px);
          opacity: 0.55;
          pointer-events: none;
          user-select: none;
        }
        .pathway-course-locked-overlay {
          position: absolute;
          inset: 0;
          z-index: 2;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 24px;
          background: linear-gradient(
            180deg,
            rgba(13, 34, 39, 0.18) 0%,
            rgba(13, 34, 39, 0.55) 45%,
            rgba(13, 34, 39, 0.72) 100%
          );
          border: 0;
          cursor: pointer;
        }
        .pathway-course-locked-title {
          margin: 0;
          max-width: 18rem;
          text-align: center;
          font-size: 22px;
          font-weight: 700;
          line-height: 1.3;
          letter-spacing: -0.02em;
          color: #fff;
        }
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
          .characters-page-root {
            overflow-x: hidden;
          }
          .characters-page {
            padding-top: 72px;
            padding-bottom: 120px;
          }
          .result-character {
            font-size: 24px;
            margin-top: 28px;
            line-height: 1.2;
          }
          .result-character-desc {
            font-size: 14px;
            margin-top: 8px;
            padding: 0 4px;
          }
          .character-detail-panel {
            margin-top: 28px;
          }
          .character-result-desc {
            font-size: 14px;
            line-height: 1.55;
            margin-bottom: 4px;
          }
          .stats-row {
            grid-template-columns: repeat(3, minmax(0, 1fr));
            gap: 8px;
            margin-top: 22px;
            padding: 0 2px;
            box-sizing: border-box;
          }
          .character-result-div {
            padding: 14px 8px;
            border-radius: 12px;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            min-height: 84px;
          }
          .characters-page-root .character-result-div-ttl {
            font-size: 15px;
            line-height: 1.2;
            word-break: break-word;
          }
          .characters-page-root .character-result-div-ttl-desc {
            font-size: 11px;
            line-height: 1.35;
            margin-top: 8px;
          }
          .action-btns {
            margin-top: 22px;
            flex-direction: column;
            align-items: stretch;
            gap: 10px;
          }
          .characters-page-root .action-btns .retake-test-btn,
          .characters-page-root .action-btns .talk-to-counsellor-btn {
            width: 100%;
            min-width: 0;
          }
          .characters-page-root .personality-title-2 {
            font-size: 18px;
            margin-top: 40px;
            margin-bottom: 14px;
            padding: 0 8px;
            line-height: 1.3;
          }
          .pathway-course-suggested-note {
            font-size: 13px;
            padding: 0 8px;
          }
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
                  <div className="character-cards-row" ref={cardsRowRef}>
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
                          className="talk-to-counsellor-btn"
                          onClick={() => setCounsellorOpen(true)}
                        >
                          {t("talkToCounsellor")}
                        </button>
                        <Link href="/personality" className="action-btn-link">
                          <button type="button" className="retake-test-btn">
                            {t("retakeTest")}
                          </button>
                        </Link>
                      </div>
                    </div>
                  )}

                  {active && (
                    <>
                      <h2 className="personality-title-2">
                        {coursesSuggested
                          ? t("fieldOfStudySuggested")
                          : t("fieldOfStudyChoice")}
                      </h2>
                      {coursesLoading ? (
                        <p className="result-character-desc">{t("loadingCourses")}</p>
                      ) : courses.length === 0 ? (
                        <p className="result-character-desc">{t("noRecCoursesForCharacter")}</p>
                      ) : (
                        <>
                          {coursesSuggested ? (
                            <p className="result-character-desc pathway-course-suggested-note">
                              {t("pathwayBudgetSuggestedNote")}
                            </p>
                          ) : null}
                          <div className="pathway-course-list">
                            {(member ? courses : courses.slice(0, 1)).map((course) => (
                              <PathwayCourseListRow
                                key={course.id}
                                course={course}
                                prefs={prefs}
                                requireSignup={!member}
                                t={t}
                              />
                            ))}
                            {!member && courses.length > 1 ? (
                              <div className="pathway-course-locked">
                                <div className="pathway-course-locked-stack" aria-hidden>
                                  {courses.slice(1, 4).map((course) => (
                                    <PathwayCourseListRow
                                      key={`locked-${course.id}`}
                                      course={course}
                                      prefs={prefs}
                                      requireSignup
                                      t={t}
                                    />
                                  ))}
                                </div>
                                <button
                                  type="button"
                                  className="pathway-course-locked-overlay"
                                  onClick={openSignupModal}
                                >
                                  <p className="pathway-course-locked-title">
                                    {t("signUpToAccessAllCourses")}
                                  </p>
                                </button>
                              </div>
                            ) : null}
                          </div>
                        </>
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

function pathwayPtptnDisplay(course: RecommendedCourseRow, prefs: PathwayMatchInput | null) {
  const mode = ptptnStudyMode(course.ptptn.title, course.duration);
  const preview = ptptnCourseFeePreview(course.ptptn, mode);
  const maximum = preview.status === "fullTime"
    ? preview.annual[0]
    : preview.status === "ceiling" && "amount" in preview
      ? preview.amount
      : null;
  if (maximum == null) return null;

  const loanLabel = "pathwayPtptnAnnualLoan" as const;
  if (!prefs) {
    return { labelKey: loanLabel, amount: maximum };
  }

  const tier = ptptnIncomeTier(prefs.income);
  const malaysian = prefs.malaysian === 1 ? true : prefs.malaysian === 2 ? false : undefined;
  const entry = ptptnEntryCheck(course.ptptn.level, prefs.ptptn);
  const estimate = estimatePtptn({
    course: course.ptptn,
    mode,
    verifiedRate: "",
    age: prefs.ptptn?.age,
    malaysian,
    incomeAtMost8000: tier === 0 || tier === 1 ? true : tier === 2 ? false : undefined,
    str: tier === 0 ? true : tier != null ? false : undefined,
    localStudy: true,
    priorLoan: "unknown",
  });

  if (entry?.met === false || estimate.blockers.length > 0) {
    return { labelKey: "ptptnNotEligible" as const, amount: null };
  }
  if (estimate.annual != null) {
    return { labelKey: loanLabel, amount: estimate.annual };
  }
  if (estimate.possibleAnnual) {
    return {
      labelKey: loanLabel,
      amount: estimate.possibleAnnual[0],
      amountMax: estimate.possibleAnnual[1],
    };
  }
  return { labelKey: loanLabel, amount: maximum };
}

function PathwayCourseListRow({
  course,
  prefs,
  requireSignup,
  t,
}: {
  course: RecommendedCourseRow;
  prefs: PathwayMatchInput | null;
  requireSignup?: boolean;
  t: (key: string, fallback?: string) => string;
}) {
  const discount = Math.max(0, course.scholarshipDiscount || 0);
  const gross = course.grossTotal > 0 ? course.grossTotal : course.amount;
  const net = course.netTotal > 0 || discount > 0 ? course.netTotal : gross;
  const ptptn = pathwayPtptnDisplay(course, prefs);
  const hasFeeLines = course.amount > 0 || (course.fees?.length ?? 0) > 0 || discount > 0;
  const feeUnavailable = !hasFeeLines && (!course.ttl_fees || course.ttl_fees === "—");
  const applyHref = `/course-application/${course.url_code}`;

  function onApplyClick(event: MouseEvent<HTMLAnchorElement>) {
    if (!requireSignup) return;
    event.preventDefault();
    setPathwayPendingAuth({
      save: true,
      redirect: applyHref,
      preferredCourseId: course.id,
    });
    openSignupModal();
  }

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
          <Link href={applyHref} className="pathway-course-apply" onClick={onApplyClick}>
            {t("apply")}
          </Link>
        </div>
      </div>
      <div className="pathway-course-row-fee">
        <p className="pathway-course-row-fee-heading">{t("courseFeesAndFunding")}</p>
        <dl className="pathway-course-fees">
          {hasFeeLines ? (
            <>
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
                  <dt>
                    {course.scholarshipEligible
                      ? t("courseScholarshipDiscount")
                      : t("courseScholarshipUpTo")}
                  </dt>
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
            </>
          ) : feeUnavailable ? (
            <div>
              <dt>{t("pathwayCourseFeesUnavailable")}</dt>
              <dd>—</dd>
            </div>
          ) : (
            <div>
              <dt>{t("totalFeeLabel")}</dt>
              <dd>{course.ttl_fees}</dd>
            </div>
          )}
          {ptptn && (
            <div className="pathway-course-ptptn">
              <dt>{t(ptptn.labelKey)}</dt>
              <dd>
                {ptptn.amount == null
                  ? "—"
                  : ptptn.amountMax != null
                    ? `${formatMoney(ptptn.amount)} - ${formatMoney(ptptn.amountMax)}`
                    : formatMoney(ptptn.amount)}
              </dd>
            </div>
          )}
        </dl>
      </div>
    </article>
  );
}
