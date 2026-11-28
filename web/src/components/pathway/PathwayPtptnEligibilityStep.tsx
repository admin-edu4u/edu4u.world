"use client";

import { CheckCircle } from "@phosphor-icons/react/dist/ssr";
import { useT } from "@/components/LocaleProvider";
import { formatMoney } from "@/lib/money";
import { PATHWAY_INCOME_OPTIONS } from "@/lib/i18n/pathwayQuizMeta";
import {
  MQA_ENTRY_URL,
  PTPTN_RULES_URL,
  ptptnCourseLevelFromPathway,
  ptptnEntryCheck,
  ptptnIncomeTier,
  ptptnPathwayLoanBands,
  type PtptnQuizProfile,
} from "@/lib/pathwayPtptn";
import "./PathwayPtptnEligibilityStep.css";

function CheckMark({ ok }: { ok: boolean }) {
  return (
    <CheckCircle
      className={`pathway-ptptn-check${ok ? " is-ok" : " is-muted"}`}
      weight="fill"
      size={22}
      aria-hidden
    />
  );
}

function Value({
  ok,
  children,
}: {
  ok: boolean;
  children: string;
}) {
  return (
    <span className="pathway-ptptn-value">
      <span>{children}</span>
      <CheckMark ok={ok} />
    </span>
  );
}

export function PathwayPtptnEligibilityStep({
  malaysian,
  age,
  income,
  studyLevel,
  uniType,
  profile,
}: {
  malaysian?: number;
  age?: number;
  income?: number;
  studyLevel?: number;
  uniType?: number;
  profile: PtptnQuizProfile;
}) {
  const t = useT();
  const citizenOk = malaysian === 1;
  const citizenBlocked = malaysian === 2;
  const ageOk = age != null && age <= 45;
  const ageBlocked = age != null && age > 45;
  const incomeOption = PATHWAY_INCOME_OPTIONS.find((option) => option.id === income);
  const incomeLabel = incomeOption ? t(incomeOption.key) : t("ptptnUnknown");
  const tier = ptptnIncomeTier(income);
  const incomeOk = tier != null;
  const personalBlocked = citizenBlocked || ageBlocked;
  const personalOk = citizenOk && ageOk && incomeOk;

  const bands = ptptnPathwayLoanBands(studyLevel, uniType);
  const courseLevel = ptptnCourseLevelFromPathway(studyLevel);
  const entry = courseLevel != null ? ptptnEntryCheck(courseLevel, profile) : null;
  const entryBlocked = entry?.met === false;
  const loanBlocked = personalBlocked || entryBlocked;
  const tierLabel = tier === 0
    ? t("pathwayPtptnLoanTierMax")
    : tier === 1
      ? t("ptptnFeeTier75")
      : tier === 2
        ? t("ptptnFeeTier50")
        : t("ptptnMoreDetails");
  const tierShort = tier === 0
    ? t("pathwayPtptnTierMaxShort")
    : tier === 1
      ? t("pathwayPtptnTier75Short")
      : tier === 2
        ? t("pathwayPtptnTier50Short")
        : t("ptptnUnknown");

  const entryDetail = entry == null
    ? null
    : "cgpa" in entry
      ? t("ptptnGradeCgpa").replace("{cgpa}", String(entry.cgpa))
      : t("ptptnGradeCount")
        .replace("{count}", String(entry.count))
        .replace("{required}", String(entry.required));
  const entryStatus = entry == null
    ? null
    : entry.met
      ? t(entry.provisional ? "ptptnGradeProvisional" : "ptptnGradeMet")
      : t(entry.provisional ? "ptptnGradeProvisionalShort" : "ptptnGradeShort");
  const entryTone = entry == null
    ? undefined
    : entry.met
      ? (entry.provisional ? "warn" as const : "ok" as const)
      : "bad" as const;

  return (
    <div className="pathway-fields pathway-ptptn-eligibility">
      <div className="pathway-field">
        <label className="pathway-field-label">{t("pathwayPtptnEligibilityTitle")}</label>
        <p className="pathway-ptptn-intro">{t("pathwayPtptnEligibilityIntro")}</p>
        <a className="pathway-ptptn-link" href={PTPTN_RULES_URL} target="_blank" rel="noreferrer">
          {t("ptptnRulesLink")}
        </a>
      </div>

      <div className="pathway-field">
        <label className="pathway-field-label">{t("pathwayPtptnPersonalTitle")}</label>
        <div className="pathway-ptptn-panel">
          <div className="pathway-ptptn-row">
            <span className="pathway-ptptn-label">{t("ptptnCitizen")}</span>
            <Value ok={citizenOk}>
              {citizenBlocked ? t("no") : citizenOk ? t("yes") : t("ptptnUnknown")}
            </Value>
          </div>
          <div className="pathway-ptptn-row">
            <span className="pathway-ptptn-label">{t("ptptnAge")}</span>
            <Value ok={ageOk}>
              {age != null ? String(age) : t("ptptnUnknown")}
            </Value>
          </div>
          <div className="pathway-ptptn-row">
            <span className="pathway-ptptn-label">{t("ptptnIncome")}</span>
            <Value ok={incomeOk}>{incomeLabel}</Value>
          </div>
          <div className="pathway-ptptn-row">
            <span className="pathway-ptptn-label">{t("pathwayPtptnFundingTier")}</span>
            <Value ok={incomeOk}>{tierShort}</Value>
          </div>
          <div className="pathway-ptptn-row">
            <span className="pathway-ptptn-label">{t("pathwayPtptnStatusLabel")}</span>
            <Value ok={personalOk}>
              {personalBlocked
                ? t("ptptnNotEligible")
                : personalOk
                  ? t("pathwayPtptnPersonalOk")
                  : t("ptptnMoreDetails")}
            </Value>
          </div>
        </div>
      </div>

      <div className="pathway-field">
        <label className="pathway-field-label">{t("pathwayPtptnLoanTitle")}</label>
        <div className="pathway-ptptn-panel">
          {loanBlocked ? (
            <p className="pathway-ptptn-empty">
              {entryBlocked
                ? t("pathwayPtptnLoanBlockedGrades")
                : citizenBlocked
                  ? t("ptptnBlock_citizenship")
                  : t("ptptnBlock_age")}
            </p>
          ) : bands.length === 0 ? (
            <p className="pathway-ptptn-empty">{t("pathwayPtptnLoanUnavailable")}</p>
          ) : tier == null ? (
            <p className="pathway-ptptn-empty">{t("pathwayPtptnLoanNeedIncome")}</p>
          ) : (
            <>
              {bands.map((band) => (
                <div className="pathway-ptptn-row pathway-ptptn-row--loan" key={band.id}>
                  <span className="pathway-ptptn-label">{t(band.labelKey)}</span>
                  <span className="pathway-ptptn-amount">
                    <strong>{formatMoney(band.annual[tier])}</strong>
                    <span>{t("ptptnPerYear")}</span>
                  </span>
                </div>
              ))}
              <p className="pathway-ptptn-note">
                {tierLabel}. {t("pathwayPtptnLoanNote")}
              </p>
            </>
          )}
        </div>
      </div>

      <div className="pathway-field">
        <label className="pathway-field-label">{t("pathwayPtptnEntryTitle")}</label>
        <div className="pathway-ptptn-panel">
          {entry == null || !entryDetail || !entryStatus ? (
            <p className="pathway-ptptn-empty">{t("pathwayPtptnEntryUnavailable")}</p>
          ) : (
            <div className="pathway-ptptn-entry">
              <Value ok={entryTone === "ok"}>{entryStatus}</Value>
              <p className="pathway-ptptn-note">{entryDetail}</p>
            </div>
          )}
          <a className="pathway-ptptn-link" href={MQA_ENTRY_URL} target="_blank" rel="noreferrer">
            {t("ptptnMqaLink")}
          </a>
        </div>
      </div>
    </div>
  );
}
