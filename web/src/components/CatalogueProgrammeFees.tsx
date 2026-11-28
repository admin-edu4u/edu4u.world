import { formatMoney } from "@/lib/money";
import { catalogueMetadata, feeOptionAmount, programmeFeeLabel, type ProgrammeFeeOption } from "@/lib/programmeCatalogue";
import type { ReactNode } from "react";
import "./CatalogueProgrammeFees.css";

type FeeLine = { label: string; amount: number };
type CatalogueFees = NonNullable<ReturnType<typeof catalogueMetadata>>;

export function CourseFeeBreakdown({ lines, total, discount, t, totalLabel, discountLabel }: {
  lines: FeeLine[];
  total: number;
  discount: number;
  t: (key: string) => string;
  totalLabel?: string;
  discountLabel?: string;
}) {
  const deduction = Math.min(total, Math.max(0, discount));
  const net = Math.max(0, total - deduction);
  // A single fee equal to the total doesn't need its own row.
  const showLines = deduction > 0 || lines.length > 1 || lines[0]?.amount !== total;
  return (
    <dl className="course-fee-breakdown">
      {showLines && lines.map(({ label, amount }, index) => (
        <div key={`${label}-${index}`}><dt>{label}</dt><dd>{formatMoney(amount)}</dd></div>
      ))}
      {deduction > 0 && (
        <div className="course-fee-saving">
          <dt>{discountLabel ?? t("courseScholarshipUpTo")}</dt>
          <dd>−{formatMoney(deduction)}</dd>
        </div>
      )}
      <div className={`course-fee-result${deduction > 0 ? " is-discounted" : ""}`}>
        <dt>{totalLabel ?? t("courseEstimatedNet")}</dt>
        <dd>
          {deduction > 0 && <span className="course-fee-original">{formatMoney(total)}</span>}
          <span className="course-fee-net">{formatMoney(net)}</span>
        </dd>
      </div>
    </dl>
  );
}

function scheduleLines(option: ProgrammeFeeOption, t: (key: string) => string) {
  return [
    [programmeFeeLabel(option.estimated ? "estimate" : "total", t), option.total],
    [programmeFeeLabel("tuition", t), option.tuition],
    [programmeFeeLabel("annual", t), option.annualTuition],
    [t("feeApplication"), option.application],
    [t("feeRegistration"), option.registration],
    [t("feeResource"), option.resource],
    [programmeFeeLabel("conditional", t), option.conditionalNet],
  ] as const;
}

function ProgrammeFeeSourceText({ option, t }: { option: ProgrammeFeeOption; t: (key: string) => string }) {
  return (
    <>
      {option.basis && <p>{option.basis}</p>}
      {option.conditions && <p>{option.conditions}</p>}
      {option.sourceUrl && /^https:\/\//.test(option.sourceUrl) && <p><a className="programme-fee-link" href={option.sourceUrl}>{t("publishedFeeSource")}</a></p>}
      {option.document && <p className="programme-fee-facts">{option.document}</p>}
    </>
  );
}

export function ProgrammeFeeSchedule({ option, inline = false, t }: {
  option: ProgrammeFeeOption;
  inline?: boolean;
  t: (key: string) => string;
}) {
  const lines = scheduleLines(option, t).filter(([label, amount]) => amount != null &&
    !(label === programmeFeeLabel("tuition", t) && amount === option.total));
  const scope = [option.campus, option.mode, option.year || t("courseFeeYearUnknown")].filter(Boolean).join(" · ");
  const content = (
    <>
      {option.duration && <p className="programme-fee-facts">{t("feeDurationPrefix")} {option.duration}</p>}
      {lines.length > 0 ? <dl className="programme-fee-lines">{lines.map(([label, amount]) =>
        <div key={label}><dt>{label}</dt><dd>{formatMoney(amount)}</dd></div>
      )}</dl> : <p>{t("contactInstitutionForFees")}</p>}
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
          {headline && <span className="programme-fee-option-price"> · {programmeFeeLabel(headline.kind, t)} {formatMoney(headline.amount)}</span>}
        </span>
      </summary>
      {content}
      <ProgrammeFeeSourceText option={option} t={t} />
    </details>
  );
}

export function CatalogueProgrammeFees({ catalogue, amount, total, fees, discount, discountLabel, hasAdditionalMmuCharges, children, t }: {
  catalogue: CatalogueFees;
  amount: number;
  total: number;
  fees: FeeLine[];
  discount: number;
  discountLabel?: string;
  hasAdditionalMmuCharges: boolean;
  children?: ReactNode;
  t: (key: string) => string;
}) {
  const annualTuition = catalogue.amount("annualTuition");
  const conditional = catalogue.amount("conditionalNet");
  const kind = catalogue.text("feeKind") || "total";
  const options = catalogue.options();
  const scope = [catalogue.text("studentCategory"), catalogue.text("feeCampus"), catalogue.text("feeMode")].filter(Boolean);
  if (options.length) return (
    <>
      {options.map((option) => <ProgrammeFeeSchedule key={option.row} option={option} inline t={t} />)}
      {children}
    </>
  );

  const itemisedChargesAreSeparate = kind === "tuition" || hasAdditionalMmuCharges;
  const mainLabel = itemisedChargesAreSeparate ? t("tuitionFees") : programmeFeeLabel(kind, t);
  const lines = fees.length > 0 || itemisedChargesAreSeparate
    ? [{ label: mainLabel, amount }, ...fees]
    : [{ label: mainLabel, amount }];
  const limitedAmount = kind === "annual" ? annualTuition : kind === "partial" ? catalogue.amount("feePartial") : conditional;
  return (
    <>
      {scope.length > 0 && <p className="course-fee-scope">{scope.join(" · ")}</p>}
      {amount > 0 ? (
        <CourseFeeBreakdown
          lines={lines}
          total={total}
          discount={discount}
          discountLabel={discountLabel}
          totalLabel={kind === "estimate" ? t("courseEstimatedFees") : undefined}
          t={t}
        />
      ) : limitedAmount != null ? (
        <dl className="course-fee-breakdown">
          <div className="course-fee-result"><dt>{programmeFeeLabel(kind, t)}</dt><dd>{formatMoney(limitedAmount)}</dd></div>
        </dl>
      ) : <p>{t("contactForFees")}</p>}
      {hasAdditionalMmuCharges && <p className="course-fee-extra">{t("courseMmuFeeNote")}</p>}
      {children}
    </>
  );
}
