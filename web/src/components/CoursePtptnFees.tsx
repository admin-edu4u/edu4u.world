"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useT } from "@/components/LocaleProvider";
import { useMemberAuth } from "@/components/MemberAuthProvider";
import { formatMoney, formatMoneyRange } from "@/lib/money";
import {
  estimatePtptn, MY_PTPTN_URL, PTPTN_RULES_URL, ptptnCourseFeePreview, ptptnEntryCheck, ptptnFeeBalance, ptptnIncomeBand,
  type PtptnCourse, type PtptnMode, type PtptnQuizProfile, type PtptnStudentProfile,
} from "@/lib/pathwayPtptn";
import { linkPathwayGradesToMember, loadPathwayMatchInput, type PathwayMatchInput } from "@/lib/pathwayQuizStorage";
import "./CoursePtptnFees.css";

const MODE_LABELS = { fullTime: "ptptnFullTime", partTime: "ptptnPartTime", distance: "ptptnDistance" } as const;

type CourseLoanProps = { course: PtptnCourse; mode: PtptnMode; listedFees?: number };

function hasGrades(profile?: PtptnQuizProfile) {
  return profile?.cgpa != null || Boolean(profile?.grades?.length);
}

function FeeFigures({
  label, minimum, maximum = minimum, listedFees, course, mode,
}: CourseLoanProps & { label: string; minimum: number; maximum?: number }) {
  const t = useT();
  const balance = mode === "fullTime" ? ptptnFeeBalance(listedFees, course.months, minimum, maximum) : undefined;
  return (
    <>
      <dl className="course-fee-breakdown course-ptptn-figures">
        <div>
          <dt>{label}<span className="course-ptptn-mode">{t(MODE_LABELS[mode])}</span></dt>
          <dd>
            {minimum === maximum ? formatMoney(maximum) : formatMoneyRange(minimum, maximum)}
            <span className="course-ptptn-unit">{t("ptptnPerYear")}</span>
          </dd>
        </div>
      </dl>
      {balance && (
        <div className="course-ptptn-balance">
          <span>{t("ptptnFeeBalance")}</span>
          <strong>{balance.minimum === balance.maximum
            ? formatMoney(balance.minimum) : formatMoneyRange(balance.minimum, balance.maximum)}</strong>
          <p className="course-ptptn-note">{t("ptptnFeeBalanceNote")}</p>
        </div>
      )}
    </>
  );
}

function MemberEstimate({ memberId, maximum, ...props }: CourseLoanProps & { memberId: number; maximum: number }) {
  const { course, mode } = props;
  const t = useT();
  const [account, setAccount] = useState<PtptnStudentProfile | null>();
  const [pathway, setPathway] = useState<PathwayMatchInput | null>(null);
  const [str, setStr] = useState("");
  const [incomeBand, setIncomeBand] = useState<string>();

  useEffect(() => {
    const controller = new AbortController();
    async function readProfile() {
      try {
        const response = await fetch("/api/member/ptptn-profile", { signal: controller.signal });
        const result = await response.json() as { status: boolean; profile?: PtptnStudentProfile };
        if (!controller.signal.aborted) setAccount(response.ok && result.status ? result.profile ?? {} : null);
      } catch {
        if (!controller.signal.aborted) setAccount(null);
      } finally {
        if (!controller.signal.aborted) setPathway(loadPathwayMatchInput());
      }
    }
    void readProfile();
    return () => controller.abort();
  }, []);

  const publishedMaximum = <FeeFigures {...props} label={t("ptptnFeeGuestMaximum")} minimum={maximum} listedFees={undefined} />;
  if (account === undefined) return publishedMaximum;

  const local = pathway?.ptptnMemberId === memberId && hasGrades(pathway.ptptn) ? pathway : null;
  const grades = local?.ptptn ?? account ?? undefined;
  const entry = ptptnEntryCheck(course.level, grades);
  const availableLocal = pathway?.ptptnMemberId == null && hasGrades(pathway?.ptptn);
  const defaultIncome = ptptnIncomeBand(local?.income) ?? account?.incomeAtMost8000;
  const income = incomeBand ?? (defaultIncome == null ? "" : defaultIncome ? "low" : "high");
  const estimate = estimatePtptn({
    course, mode, verifiedRate: "",
    age: account?.age ?? local?.ptptn?.age,
    malaysian: account?.malaysian ?? (local?.malaysian === 1 ? true : local?.malaysian === 2 ? false : undefined),
    incomeAtMost8000: income === "" ? undefined : income === "low",
    str: str === "" ? undefined : str === "yes",
    localStudy: true, priorLoan: "unknown",
  });
  const annual = estimate.annual == null ? estimate.possibleAnnual : [estimate.annual, estimate.annual] as const;

  return (
    <>
      {(!entry?.met || !annual || estimate.blockers.length > 0) && publishedMaximum}
      {entry ? (
        <div className="course-ptptn-entry">
          <strong>{t("ptptnFeeYourGrades")}</strong>
          <p className="course-ptptn-note">
            {"cgpa" in entry ? t("ptptnGradeCgpa").replace("{cgpa}", String(entry.cgpa))
              : t("ptptnGradeCount").replace("{count}", String(entry.count)).replace("{required}", String(entry.required))}{" "}
            {t(entry.met ? "ptptnGradeMet" : entry.provisional ? "ptptnGradeProvisionalShort" : "ptptnGradeShort")}{" "}
            {entry.provisional ? t("ptptnGradeProvisional") : null}
          </p>
        </div>
      ) : (
        <div className="course-ptptn-entry">
          <p className="course-ptptn-note">{t(hasGrades(grades) ? "ptptnGradeReview" : account ? "ptptnFeeGradesMissing" : "ptptnFeeGradeLoadError")}</p>
          {availableLocal && (
            <button type="button" className="course-ptptn-link" onClick={() => setPathway(linkPathwayGradesToMember(memberId))}>
              {t("ptptnFeeUsePathwayGrades")}
            </button>
          )}
          {!hasGrades(grades) && <Link className="course-ptptn-link" href="/personality">{t("ptptnFeeAddGrades")}</Link>}
        </div>
      )}
      {estimate.blockers.length > 0 ? (
        <ul className="course-ptptn-checks">{estimate.blockers.map(reason => <li key={reason}>{t(`ptptnBlock_${reason}`)}</li>)}</ul>
      ) : entry?.met && annual ? (
        <>
          {mode === "fullTime" && (
            <div className="course-ptptn-inputs">
              <label>
                {t("ptptnStr")}
                <select value={str} onChange={event => setStr(event.target.value)}>
                  <option value="">{t("ptptnUnknown")}</option>
                  <option value="yes">{t("yes")}</option>
                  <option value="no">{t("no")}</option>
                </select>
              </label>
              {str !== "yes" && (
                <label>
                  {t("ptptnIncome")}
                  <select value={income} onChange={event => setIncomeBand(event.target.value)}>
                    <option value="">{t("ptptnUnknown")}</option>
                    <option value="low">{t("ptptnFeeIncomeLow")}</option>
                    <option value="high">{t("ptptnFeeIncomeHigh")}</option>
                  </select>
                </label>
              )}
            </div>
          )}
          <div aria-live="polite">
            <FeeFigures {...props} label={t(estimate.annual == null ? "coursePtptnRange" : "ptptnTitle")} minimum={annual[0]} maximum={annual[1]} />
          </div>
        </>
      ) : null}
    </>
  );
}

export function CoursePtptnFees(props: CourseLoanProps) {
  const t = useT();
  const { member } = useMemberAuth();
  const preview = ptptnCourseFeePreview(props.course, props.mode);
  const amount = preview.status === "fullTime" ? preview.annual[0] : preview.status === "ceiling" ? preview.amount : undefined;
  if (preview.status === "overseas" || preview.status === "unsupportedCourse") return null;

  return (
    <div className="course-ptptn">
      {amount == null ? <p className="course-ptptn-note">{t("ptptnCheck_course")}</p> : (
        <>
          {member ? <MemberEstimate key={member.userId} {...props} memberId={member.userId} maximum={amount} /> : (
            <FeeFigures {...props} label={t("ptptnFeeGuestMaximum")} minimum={amount} />
          )}
          <p className="course-ptptn-note">{t("coursePtptnRepayable")}</p>
        </>
      )}
      <div className="course-ptptn-actions">
        {!member && amount != null && (
          <button type="button" className="course-ptptn-link" onClick={() => window.dispatchEvent(new CustomEvent("edu4u:open-modal", { detail: { kind: "login" } }))}>
            {t("ptptnFeeSignInWithGrades")}
          </button>
        )}
        <a className="course-ptptn-link" href={amount == null ? PTPTN_RULES_URL : MY_PTPTN_URL} target="_blank" rel="noreferrer">
          {t(amount == null ? "ptptnRulesLink" : "ptptnMyLink")}
        </a>
      </div>
    </div>
  );
}
