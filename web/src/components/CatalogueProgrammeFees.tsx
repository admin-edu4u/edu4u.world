import { formatMoney } from "@/lib/money";
import { catalogueMetadata, feeOptionAmount, programmeFeeLabel, type ProgrammeFeeOption } from "@/lib/programmeCatalogue";
import type { ReactNode } from "react";

import "./CatalogueProgrammeFees.css";

type FeeLine = { label: string; amount: number };
type CatalogueFees = NonNullable<ReturnType<typeof catalogueMetadata>>;

export function CourseFeeBreakdown({ lines, total, discount, award, t, totalLabel, netLabel }: {
  lines: FeeLine[];
  total: number;
  discount: number;
  award?: ReactNode;
  t: (key: string) => string;
  totalLabel?: string;
  netLabel?: string;
}) {
  const deduction = Math.min(total, Math.max(0, discount));
  // A single fee equal to the total doesn't need its own row.
  const showLines = deduction > 0 || lines.length > 1 || lines[0]?.amount !== total;
  return (
    <dl className="course-fee-breakdown">
      {showLines && lines.map(({ label, amount }, index) => (
        <div key={`${label}-${index}`}><dt>{label}</dt><dd>{formatMoney(amount)}</dd></div>
      ))}
      {deduction > 0 && (
        <div className="course-fee-saving">
          <dt>{t("courseScholarshipUpTo")}{award && <span className="course-award-name">{award}</span>}</dt>
          <dd>−{formatMoney(deduction)}</dd>
        </div>
      )}
      <div className="course-fee-result">
        <dt>{deduction > 0 ? netLabel ?? t("courseEstimatedNet") : totalLabel ?? t("totalCourseFees")}</dt>
        <dd>{formatMoney(total - deduction)}</dd>
      </div>
    </dl>
  );
}

function scheduleLines(option: ProgrammeFeeOption) {
  return [
    [programmeFeeLabel(option.estimated ? "estimate" : "total"), option.total],
    [programmeFeeLabel("tuition"), option.tuition],
    [programmeFeeLabel("annual"), option.annualTuition],
    ["Application fee", option.application],
    ["Registration fee", option.registration],
    ["Resource fee", option.resource],
    [programmeFeeLabel("conditional"), option.conditionalNet],
  ] as const;
}

function ProgrammeFeeSourceText({ option }: { option: ProgrammeFeeOption }) {
  return (
    <>
      {option.basis && <p>{option.basis}</p>}
      {option.conditions && <p>{option.conditions}</p>}
      {option.sourceUrl && /^https:\/\//.test(option.sourceUrl) && <p><a className="programme-fee-link" href={option.sourceUrl}>Published fee source</a></p>}
      {option.document && <p className="programme-fee-facts">{option.document}</p>}
    </>
  );
}

export function ProgrammeFeeSchedule({ option, inline = false }: { option: ProgrammeFeeOption; inline?: boolean }) {
  const lines = scheduleLines(option).filter(([label, amount]) => amount != null &&
    !(label === programmeFeeLabel("tuition") && amount === option.total));
  const scope = [option.campus, option.mode, option.year || "Fee year unconfirmed"].filter(Boolean).join(" · ");
  const content = (
    <>
      {option.duration && <p className="programme-fee-facts">Duration {option.duration}</p>}
      {lines.length > 0 ? <dl className="programme-fee-lines">{lines.map(([label, amount]) =>
        <div key={label}><dt>{label}</dt><dd>{formatMoney(amount)}</dd></div>
      )}</dl> : <p>Contact the institution for a fee quote.</p>}
    </>
  );

  if (inline) return (
    <section className="course-info-section course-fee-notes">
      <h3>{option.name}</h3>
      <p className="course-fee-scope">{scope}</p>
      {content}
    </section>
  );

  const headline = feeOptionAmount(option);
  return (
    <details className="programme-fee-option">
      <summary>
        {option.name}
        <span className="programme-fee-summary">
          {scope}
          {headline && <span className="programme-fee-option-price"> · {programmeFeeLabel(headline.kind)} {formatMoney(headline.amount)}</span>}
        </span>
      </summary>
      {content}
      <ProgrammeFeeSourceText option={option} />
    </details>
  );
}

export function CatalogueProgrammeFees({ catalogue, amount, total, fees, discount, award, hasAdditionalMmuCharges, children, t }: {
  catalogue: CatalogueFees;
  amount: number;
  total: number;
  fees: FeeLine[];
  discount: number;
  award?: ReactNode;
  hasAdditionalMmuCharges: boolean;
  children?: ReactNode;
  t: (key: string) => string;
}) {
  const annualTuition = catalogue.amount("annualTuition");
  const conditional = catalogue.amount("conditionalNet");
  const feeYear = catalogue.amount("feeYear");
  const kind = catalogue.text("feeKind") || "total";
  const options = catalogue.options();
  const scope = [catalogue.text("studentCategory"), catalogue.text("feeCampus"), catalogue.text("feeMode")].filter(Boolean);
  if (options.length) return (
    <>
      {options.map((option) => <ProgrammeFeeSchedule key={option.row} option={option} inline />)}
      {children}
    </>
  );

  const itemisedChargesAreSeparate = kind === "tuition" || hasAdditionalMmuCharges;
  const limitedAmount = kind === "annual" ? annualTuition : kind === "partial" ? catalogue.amount("feePartial") : conditional;
  return (
    <>
      <p className="course-fee-scope">{[...scope, feeYear || t("courseFeeYearUnknown")].join(" · ")}</p>
      {amount > 0 ? (
        <CourseFeeBreakdown
          lines={itemisedChargesAreSeparate ? [{ label: t("tuitionFees"), amount }, ...fees] : [{ label: programmeFeeLabel(kind), amount }]}
          total={total}
          discount={discount}
          award={award}
          totalLabel={hasAdditionalMmuCharges ? t("courseFeeSubtotal") : kind === "estimate" ? t("courseEstimatedFees") : undefined}
          netLabel={hasAdditionalMmuCharges ? t("courseEstimatedSubtotal") : undefined}
          t={t}
        />
      ) : limitedAmount != null ? (
        <dl className="course-fee-breakdown">
          <div className="course-fee-result"><dt>{programmeFeeLabel(kind)}</dt><dd>{formatMoney(limitedAmount)}</dd></div>
        </dl>
      ) : <p>{t("contactForFees")}</p>}
      {hasAdditionalMmuCharges && <p className="course-fee-extra">{t("courseMmuFeeNote")}</p>}
      {children}
    </>
  );
}

