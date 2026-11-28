"use client";

import { useT } from "@/components/LocaleProvider";
import {
  MQA_ENTRY_URL,
  PTPTN_RULES_URL,
  ptptnEntryCheck,
  type PtptnQuizProfile,
} from "@/lib/pathwayPtptn";
import "./PathwayPtptnEligibilityStep.css";

type Route = {
  courseLevel: number;
  labelKey: string;
};

const ENTRY_ROUTES: Route[] = [
  { courseLevel: 1, labelKey: "pathwayPtptnRouteFoundation" },
  { courseLevel: 3, labelKey: "pathwayPtptnRouteDiploma" },
  { courseLevel: 4, labelKey: "pathwayPtptnRouteDegree" },
];

function StatusBadge({
  tone,
  label,
}: {
  tone: "ok" | "warn" | "bad" | "muted";
  label: string;
}) {
  return <span className={`pathway-ptptn-eligibility-badge is-${tone}`}>{label}</span>;
}

export function PathwayPtptnEligibilityStep({
  malaysian,
  age,
  profile,
}: {
  malaysian?: number;
  age?: number;
  profile: PtptnQuizProfile;
}) {
  const t = useT();
  const citizenOk = malaysian === 1;
  const citizenBlocked = malaysian === 2;
  const ageOk = age != null && age <= 45;
  const ageBlocked = age != null && age > 45;
  const personalOk = citizenOk && ageOk;
  const personalBlocked = citizenBlocked || ageBlocked;

  const routes = ENTRY_ROUTES.map((route) => {
    const entry = ptptnEntryCheck(route.courseLevel, profile);
    return { ...route, entry };
  });
  const hasAnyEntryCheck = routes.some((route) => route.entry != null);

  return (
    <section className="pathway-ptptn-eligibility" aria-labelledby="pathway-ptptn-eligibility-title">
      <header className="pathway-ptptn-eligibility-header">
        <div>
          <h2 id="pathway-ptptn-eligibility-title">{t("pathwayPtptnEligibilityTitle")}</h2>
          <p>{t("pathwayPtptnEligibilityIntro")}</p>
        </div>
        <a href={PTPTN_RULES_URL} target="_blank" rel="noreferrer">
          {t("ptptnRulesLink")}
        </a>
      </header>

      <div className="pathway-ptptn-eligibility-block">
        <div className="pathway-ptptn-eligibility-block-head">
          <h3>{t("pathwayPtptnPersonalTitle")}</h3>
          {personalBlocked ? (
            <StatusBadge tone="bad" label={t("ptptnNotEligible")} />
          ) : personalOk ? (
            <StatusBadge tone="ok" label={t("pathwayPtptnPersonalOk")} />
          ) : (
            <StatusBadge tone="warn" label={t("ptptnMoreDetails")} />
          )}
        </div>
        <ul className="pathway-ptptn-eligibility-list">
          <li>
            <span>{t("ptptnCitizen")}</span>
            {citizenBlocked ? (
              <StatusBadge tone="bad" label={t("ptptnBlock_citizenship")} />
            ) : citizenOk ? (
              <StatusBadge tone="ok" label={t("yes")} />
            ) : (
              <StatusBadge tone="muted" label={t("ptptnUnknown")} />
            )}
          </li>
          <li>
            <span>
              {t("ptptnAge")}
              {age != null ? ` · ${age}` : ""}
            </span>
            {ageBlocked ? (
              <StatusBadge tone="bad" label={t("ptptnBlock_age")} />
            ) : ageOk ? (
              <StatusBadge tone="ok" label={t("yes")} />
            ) : (
              <StatusBadge tone="muted" label={t("ptptnUnknown")} />
            )}
          </li>
        </ul>
      </div>

      <div className="pathway-ptptn-eligibility-block">
        <div className="pathway-ptptn-eligibility-block-head">
          <h3>{t("pathwayPtptnEntryRoutesTitle")}</h3>
          <a href={MQA_ENTRY_URL} target="_blank" rel="noreferrer">
            {t("ptptnMqaLink")}
          </a>
        </div>
        {!hasAnyEntryCheck ? (
          <p className="pathway-ptptn-eligibility-note">{t("pathwayPtptnEntryUnavailable")}</p>
        ) : (
          <ul className="pathway-ptptn-eligibility-routes">
            {routes.map((route) => {
              if (!route.entry) {
                return (
                  <li key={route.courseLevel}>
                    <div>
                      <strong>{t(route.labelKey)}</strong>
                      <p>{t("ptptnGradeReview")}</p>
                    </div>
                    <StatusBadge tone="muted" label={t("ptptnUnknown")} />
                  </li>
                );
              }
              const { entry } = route;
              const detail = "cgpa" in entry
                ? t("ptptnGradeCgpa").replace("{cgpa}", String(entry.cgpa))
                : t("ptptnGradeCount")
                  .replace("{count}", String(entry.count))
                  .replace("{required}", String(entry.required));
              const tone = entry.met ? (entry.provisional ? "warn" : "ok") : entry.provisional ? "warn" : "bad";
              const label = entry.met
                ? t(entry.provisional ? "ptptnGradeProvisional" : "ptptnGradeMet")
                : t(entry.provisional ? "ptptnGradeProvisionalShort" : "ptptnGradeShort");
              return (
                <li key={route.courseLevel}>
                  <div>
                    <strong>{t(route.labelKey)}</strong>
                    <p>{detail}</p>
                  </div>
                  <StatusBadge tone={tone} label={label} />
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <p className="pathway-ptptn-eligibility-next">{t("pathwayPtptnNextSteps")}</p>
    </section>
  );
}
