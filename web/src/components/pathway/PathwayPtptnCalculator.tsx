"use client";

import { useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useT } from "@/components/LocaleProvider";
import { formatMoney } from "@/lib/money";
import { PATHWAY_INCOME_OPTIONS } from "@/lib/i18n/pathwayQuizMeta";
import type { PathwayMatchInput } from "@/lib/pathwayQuizStorage";
import type { RecommendedCourseRow } from "@/lib/pathwayRecommendedCourses";
import {
  estimatePtptn, ptptnEntryCheck, ptptnIncomeBand, ptptnSemesterStatus, ptptnStudyMode,
  MQA_ENTRY_URL, MY_PTPTN_URL, PTPTN_RULES_URL, type PtptnMode,
} from "@/lib/pathwayPtptn";
import "./PathwayPtptnCalculator.css";

type Answer = "" | "yes" | "no";
type PriorLoan = Parameters<typeof estimatePtptn>[0]["priorLoan"];
type CourseAnswers = {
  mode?: PtptnMode;
  rate: string;
  hasOffer: Answer;
  registered: Answer;
  remaining: Answer;
  period: "local" | "overseas";
  months: string;
  priorLoan: PriorLoan;
  semesterStatus: string;
  gpa: string;
};
const EMPTY_COURSE: CourseAnswers = {
  rate: "", hasOffer: "", registered: "", remaining: "", period: "local", months: "",
  priorLoan: "unknown", semesterStatus: "", gpa: "",
};

function answerValue(answer: Answer) {
  return answer === "" ? undefined : answer === "yes";
}

function numberValue(value: string, max = Number.MAX_SAFE_INTEGER, integer = false) {
  if (value.trim() === "") return undefined;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 && number <= max && (!integer || Number.isInteger(number)) ? number : undefined;
}

function Field({ label, children, wide = false }: { label: string; children: ReactNode; wide?: boolean }) {
  return <label className={wide ? "pathway-ptptn-field pathway-ptptn-field-wide" : "pathway-ptptn-field"}><span>{label}</span>{children}</label>;
}

function YesNo({ label, value, onChange }: { label: string; value: Answer; onChange: (answer: Answer) => void }) {
  const t = useT();
  return (
    <Field label={label}>
      <select value={value} onChange={(event) => onChange(event.target.value as Answer)}>
        <option value="">{t("ptptnUnknown")}</option>
        <option value="yes">{t("yes")}</option>
        <option value="no">{t("no")}</option>
      </select>
    </Field>
  );
}

export function PathwayPtptnCalculator({ courses, prefs }: { courses: RecommendedCourseRow[]; prefs: PathwayMatchInput | null }) {
  const t = useT();
  const applicationChecks = useRef<HTMLDetailsElement>(null);
  const [courseId, setCourseId] = useState<number>();
  const [courseAnswers, setCourseAnswers] = useState<Record<number, CourseAnswers>>({});
  const [citizen, setCitizen] = useState<Answer>(prefs?.malaysian === 1 ? "yes" : prefs?.malaysian === 2 ? "no" : "");
  const [age, setAge] = useState(prefs?.ptptn?.age?.toString() ?? "");
  const [income, setIncome] = useState("");
  const [guardianIncome, setGuardianIncome] = useState("");
  const [dependants, setDependants] = useState("");
  const [str, setStr] = useState<Answer>("");
  const [aph, setAph] = useState<Answer>("");
  const [sspn, setSspn] = useState<Answer>("");
  const course = courses.find((item) => item.id === courseId) ?? courses[0];
  if (!course) return null;

  const details = course.ptptn;
  const incomeBand = PATHWAY_INCOME_OPTIONS.find((option) => option.id === prefs?.income);
  const answers = courseAnswers[course.id] ?? EMPTY_COURSE;
  const mode = answers.mode ?? ptptnStudyMode(details.title);
  const updateCourse = (update: Partial<CourseAnswers>) => setCourseAnswers((current) => ({
    ...current, [course.id]: { ...(current[course.id] ?? EMPTY_COURSE), ...update },
  }));
  const estimate = estimatePtptn({
    course: details, mode, verifiedRate: answers.rate,
    malaysian: answerValue(citizen), age: numberValue(age, undefined, true),
    grossIncome: numberValue(income), guardianGrossIncome: guardianIncome ? numberValue(guardianIncome) ?? null : undefined,
    incomeAtMost8000: !income ? ptptnIncomeBand(incomeBand?.id) : undefined,
    dependants: numberValue(dependants, Number.MAX_SAFE_INTEGER, true),
    str: answerValue(str), hasAph: answerValue(aph), hasSspn: answerValue(sspn),
    hasOffer: answerValue(answers.hasOffer), registered: answerValue(answers.registered),
    hasSemesterRemaining: answerValue(answers.remaining), priorLoan: answers.priorLoan, localStudy: answers.period === "local",
  });
  const { options, annual, possibleAnnual, blockers, pending, tier } = estimate;
  const rateChecks = pending.filter((reason) => ["tier", "rate", "course"].includes(reason));
  const eligibilityChecks = pending.filter((reason) => !rateChecks.includes(reason));
  const entry = ptptnEntryCheck(details.level, prefs?.ptptn);
  const maxMonths = details.months > 0 ? details.months : undefined;
  const months = numberValue(answers.months, maxMonths);
  const projection = annual != null && options.status === "fullTime" && months != null && months >= 1 && answers.remaining === "yes"
    ? annual * months / 12 : undefined;
  const paymentStatus = ptptnSemesterStatus(answers.semesterStatus, numberValue(answers.gpa, 4));
  const summary = blockers.length ? t("ptptnNotEligible") : possibleAnnual ? t("ptptnAnnualRange") : annual == null ? t("ptptnMoreDetails")
    : options.status === "ceiling" ? t("ptptnCeiling")
      : pending.length ? t("ptptnConditional") : t("ptptnAnnualEstimate");

  return (
    <section className="pathway-ptptn-panel" aria-labelledby="ptptn-title">
      <header className="pathway-ptptn-header">
        <div>
          <h2 id="ptptn-title">{t("ptptnTitle")}</h2>
          <p>{t("ptptnIntro")}</p>
        </div>
        <a href={PTPTN_RULES_URL} target="_blank" rel="noreferrer">{t("ptptnRulesLink")}</a>
      </header>
      <div className="pathway-ptptn-grid">
        <Field label={t("ptptnCourse")} wide>
          <select value={course.id} onChange={(event) => setCourseId(Number(event.target.value))}>
            {courses.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.uni_name}</option>)}
          </select>
        </Field>
        <Field label={t("ptptnMode")}>
          <select value={mode} onChange={(event) => updateCourse({
            ...EMPTY_COURSE, priorLoan: answers.priorLoan, mode: event.target.value as PtptnMode,
          })}>
            <option value="fullTime">{t("ptptnFullTime")}</option>
            <option value="partTime">{t("ptptnPartTime")}</option>
            <option value="distance">{t("ptptnDistance")}</option>
          </select>
        </Field>
        {options.status === "fullTime" && options.rates.length > 1 ? (
          <Field label={t("ptptnRateCategory")}>
            <select value={answers.rate} onChange={(event) => updateCourse({ rate: event.target.value })}>
              <option value="">{options.suggested ? t("ptptnSuggested").replace("{category}", t(`ptptnCategory_${options.suggested}`)) : t("ptptnUnknown")}</option>
              {options.rates.map((rate) => <option value={rate} key={rate}>{t(`ptptnCategory_${rate}`)}</option>)}
            </select>
          </Field>
        ) : null}
        <Field label={t("ptptnIncome")}>
          <input type="number" min="0" step="0.01" value={income} placeholder={incomeBand ? t(incomeBand.key) : undefined} onChange={(event) => setIncome(event.target.value)} />
        </Field>
        <Field label={t("ptptnDependants")}>
          <input type="number" min="0" step="1" value={dependants} onChange={(event) => setDependants(event.target.value)} />
        </Field>
        <YesNo label={t("ptptnStr")} value={str} onChange={setStr} />
      </div>
      <div className="pathway-ptptn-result" aria-live="polite">
        <div className="pathway-ptptn-amount">
          <p>{summary}</p>
          {annual != null && <strong>{formatMoney(annual)} <small>{t("ptptnPerYear")}</small></strong>}
          {possibleAnnual && <strong>{formatMoney(possibleAnnual[0])}–{formatMoney(possibleAnnual[1])} <small>{t("ptptnPerYear")}</small></strong>}
          {tier != null && options.status === "fullTime" && annual != null ? <p>{t(`ptptnTier${tier}`)}</p> : null}
          {projection != null && <p>{t("ptptnProjection").replace("{amount}", formatMoney(projection)).replace("{months}", String(months))}</p>}
        </div>
        <div>
          {blockers.length > 0 ? (
            <ul>{blockers.map((reason) => <li key={reason}>{t(`ptptnBlock_${reason}`)}</li>)}</ul>
          ) : (
            <>
              {rateChecks.length > 0 ? <ul>{rateChecks.map((reason) => <li key={reason}>{t(`ptptnCheck_${reason}`)}</li>)}</ul> : null}
              {eligibilityChecks.length > 0 ? (
                <p><a href="#ptptn-application-checks" onClick={() => { if (applicationChecks.current) applicationChecks.current.open = true; }}>{t("ptptnReviewChecks")}</a></p>
              ) : rateChecks.length === 0 ? <p>{t("ptptnOfferNote")}</p> : null}
            </>
          )}
          {options.status === "ceiling" && blockers.length === 0 ? <p>{t("ptptnCeilingNote")}</p> : null}
          {estimate.adjusted != null ? <p>{t("ptptnAdjusted").replace("{amount}", formatMoney(estimate.adjusted))}</p> : null}
        </div>
      </div>
      <div className="pathway-ptptn-entry">
        <h3>{t("ptptnEntryTitle")}</h3>
        <p>{entry ? (
          <>
            {"cgpa" in entry ? t("ptptnGradeCgpa").replace("{cgpa}", String(entry.cgpa))
              : t("ptptnGradeCount").replace("{count}", String(entry.count)).replace("{required}", String(entry.required))}{" "}
            {t(entry.met ? "ptptnGradeMet" : entry.provisional ? "ptptnGradeProvisionalShort" : "ptptnGradeShort")}{" "}
            {entry.provisional && t("ptptnGradeProvisional")}
          </>
        ) : t("ptptnGradeReview")}</p>
        <p>{t("ptptnCourseOffer")}</p>
        <div className="pathway-ptptn-links">
          <Link href={`/course-details/${course.url_code}`}>{t("ptptnCourseLink")}</Link>
          <a href={MQA_ENTRY_URL} target="_blank" rel="noreferrer">{t("ptptnMqaLink")}</a>
        </div>
      </div>
      <details className="pathway-ptptn-details" id="ptptn-application-checks" ref={applicationChecks}>
        <summary>{t("ptptnApplicationChecks")}</summary>
        {eligibilityChecks.length > 0 && blockers.length === 0 ? (
          <ul>{eligibilityChecks.map((reason) => <li key={reason}>{t(`ptptnCheck_${reason}`)}</li>)}</ul>
        ) : null}
        <div className="pathway-ptptn-grid">
          <YesNo label={t("ptptnCitizen")} value={citizen} onChange={setCitizen} />
          <Field label={t("ptptnAge")}>
            <input type="number" min="0" step="1" value={age} onChange={(event) => setAge(event.target.value)} />
          </Field>
          <Field label={t("ptptnGuardianIncome")}>
            <input type="number" min="0" step="0.01" value={guardianIncome} onChange={(event) => setGuardianIncome(event.target.value)} />
          </Field>
          <YesNo label={t("ptptnAph")} value={aph} onChange={setAph} />
          <YesNo label={t("ptptnSspn")} value={sspn} onChange={setSspn} />
          <YesNo label={t("ptptnOffer")} value={answers.hasOffer} onChange={(hasOffer) => updateCourse({ hasOffer })} />
          <YesNo label={t("ptptnRegistration")} value={answers.registered} onChange={(registered) => updateCourse({ registered })} />
          <YesNo label={t("ptptnRemaining")} value={answers.remaining} onChange={(remaining) => updateCourse({ remaining })} />
          <Field label={t("ptptnPriorLoan")}>
            <select value={answers.priorLoan} onChange={(event) => updateCourse({ priorLoan: event.target.value as PriorLoan })}>
              <option value="unknown">{t("ptptnUnknown")}</option>
              <option value="none">{t("ptptnPriorNone")}</option>
              <option value="higher">{t("ptptnPriorHigher")}</option>
              <option value="sameOrLowerSettled">{t("ptptnPriorSettled")}</option>
              <option value="sameOrLowerOutstanding">{t("ptptnPriorOutstanding")}</option>
            </select>
          </Field>
          <Field label={t("ptptnPeriod")}>
            <select value={answers.period} onChange={(event) => updateCourse({ period: event.target.value as CourseAnswers["period"] })}>
              <option value="local">{t("ptptnPeriodLocal")}</option>
              <option value="overseas">{t("ptptnPeriodOverseas")}</option>
            </select>
          </Field>
          {options.status === "fullTime" && answers.period === "local" && answers.remaining === "yes" && (
            <Field label={t("ptptnMonths")}>
              <input type="number" min="1" max={maxMonths} step="any" value={answers.months} onChange={(event) => updateCourse({ months: event.target.value })} />
            </Field>
          )}
        </div>
        <p>{t("ptptnSspnNote")} <a href={MY_PTPTN_URL} target="_blank" rel="noreferrer">{t("ptptnMyLink")}</a></p>
        <p>{t("ptptnDurationNote")}</p>
      </details>
      <details className="pathway-ptptn-details">
        <summary>{t("ptptnSemesterTitle")}</summary>
        <div className="pathway-ptptn-grid">
          <Field label={t("ptptnSemesterStatus")}>
            <select value={answers.semesterStatus} onChange={(event) => updateCourse({ semesterStatus: event.target.value })}>
              <option value="">{t("ptptnUnknown")}</option>
              {(["first", "continuing", "deferred", "suspended", "inactive"] as const).map((status) => (
                <option key={status} value={status}>{t(`ptptnStudy_${status}`)}</option>
              ))}
            </select>
          </Field>
          {answers.semesterStatus === "continuing" && (
            <Field label={t("ptptnGpa")}>
              <input type="number" min="0" max="4" step="0.01" value={answers.gpa} onChange={(event) => updateCourse({ gpa: event.target.value })} />
            </Field>
          )}
        </div>
        <p aria-live="polite">{t(`ptptnPayment_${paymentStatus}`)}</p>
        <p>{t("ptptnPaymentNote")}</p>
      </details>
    </section>
  );
}
