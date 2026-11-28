"use client";

import { useEffect, useState } from "react";
import { useT } from "@/components/LocaleProvider";
import { formatMoney, formatMoneyRange } from "@/lib/money";
import {
  estimatePtptn, ptptnCourseFeePreview, ptptnEntryCheck, ptptnFeeBalance, ptptnIncomeTier,
  type PtptnCourse, type PtptnMode,
} from "@/lib/pathwayPtptn";
import { loadPathwayMatchInput, type PathwayMatchInput } from "@/lib/pathwayQuizStorage";
import "./CoursePtptnFees.css";

const MODE_LABELS = { fullTime: "ptptnFullTime", partTime: "ptptnPartTime", distance: "ptptnDistance" } as const;

type CourseLoanProps = { course: PtptnCourse; mode: PtptnMode; listedFees?: number };

function hasPathwayPtptn(pathway: PathwayMatchInput | null) {
  const profile = pathway?.ptptn;
  if (!profile) return false;
  return profile.cgpa != null
    || Boolean(profile.grades?.length)
    || profile.age != null
    || profile.levelId != null
    || pathway?.malaysian != null
    || pathway?.income != null;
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

function GuestMaximum(props: CourseLoanProps & { maximum: number }) {
  const t = useT();
  return <FeeFigures {...props} label={t("ptptnFeeGuestMaximum")} minimum={props.maximum} />;
}

function PathwayEstimate({ pathway, maximum, ...props }: CourseLoanProps & {
  pathway: PathwayMatchInput;
  maximum: number;
}) {
  const t = useT();
  const { course, mode } = props;
  const tier = ptptnIncomeTier(pathway.income);
  const malaysian = pathway.malaysian === 1 ? true : pathway.malaysian === 2 ? false : undefined;
  const entry = ptptnEntryCheck(course.level, pathway.ptptn);
  // Pathway360 maps the three income options onto published tiers (STR is not collected).
  const estimate = estimatePtptn({
    course,
    mode,
    verifiedRate: "",
    age: pathway.ptptn?.age,
    malaysian,
    incomeAtMost8000: tier === 0 || tier === 1 ? true : tier === 2 ? false : undefined,
    str: tier === 0 ? true : tier != null ? false : undefined,
    localStudy: true,
    priorLoan: "unknown",
  });

  if (entry?.met === false || estimate.blockers.length > 0) {
    return (
      <div className="course-ptptn-ineligible">
        <p className="course-ptptn-ineligible-title">{t("ptptnNotEligible")}</p>
        {entry?.met === false && (
          <p className="course-ptptn-note">
            {"cgpa" in entry
              ? t("ptptnGradeCgpa").replace("{cgpa}", String(entry.cgpa))
              : t("ptptnGradeCount").replace("{count}", String(entry.count)).replace("{required}", String(entry.required))}{" "}
            {t(entry.provisional ? "ptptnGradeProvisionalShort" : "ptptnGradeShort")}
          </p>
        )}
        {estimate.blockers.length > 0 && (
          <ul className="course-ptptn-checks">
            {estimate.blockers.map((reason) => <li key={reason}>{t(`ptptnBlock_${reason}`)}</li>)}
          </ul>
        )}
      </div>
    );
  }

  if (estimate.annual != null) {
    return <FeeFigures {...props} label={t("ptptnAnnualEstimate")} minimum={estimate.annual} />;
  }

  if (estimate.possibleAnnual) {
    return (
      <FeeFigures
        {...props}
        label={t("ptptnAnnualRange")}
        minimum={estimate.possibleAnnual[0]}
        maximum={estimate.possibleAnnual[1]}
      />
    );
  }

  return <GuestMaximum {...props} maximum={maximum} />;
}

export function CoursePtptnFees(props: CourseLoanProps) {
  const t = useT();
  const [pathway, setPathway] = useState<PathwayMatchInput | null | undefined>(undefined);
  const preview = ptptnCourseFeePreview(props.course, props.mode);
  const maximum = preview.status === "fullTime"
    ? preview.annual[0]
    : preview.status === "ceiling"
      ? (preview as { status: "ceiling"; amount: number }).amount
      : undefined;

  useEffect(() => {
    setPathway(loadPathwayMatchInput());
  }, []);

  if (preview.status === "overseas") return null;

  if (maximum == null) {
    return (
      <div className="course-ptptn">
        <p className="course-ptptn-note">{t("ptptnCheck_course")}</p>
      </div>
    );
  }

  if (pathway === undefined) {
    return (
      <div className="course-ptptn">
        <GuestMaximum {...props} maximum={maximum} />
      </div>
    );
  }

  return (
    <div className="course-ptptn">
      {hasPathwayPtptn(pathway)
        ? <PathwayEstimate {...props} pathway={pathway!} maximum={maximum} />
        : <GuestMaximum {...props} maximum={maximum} />}
    </div>
  );
}
