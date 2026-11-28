import { formatMoney } from "@/lib/money";
import type { ProgrammeSourceRecord } from "@/lib/programmeSourceDetails";

export function ProgrammeSourceDetails({
  id,
  record,
  t,
}: {
  id: string;
  record: ProgrammeSourceRecord;
  t: (key: string) => string;
}) {
  const { checkedOn, descriptionBasis, feeComparisons, links } = record;
  const date = checkedOn?.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
  const listedLinks = Object.entries(links).filter(([label, href], index, items) =>
    /^https:\/\//i.test(href) && items.findIndex(([, other]) => other === href) === index && label !== "Official programme",
  );
  return (
    <section className="course-info-section">
      <h2>{feeComparisons?.length ? t("programmeSourcesAndFeeComparisons") : t("programmeSources")}</h2>
      <p className="programme-fee-facts">
        {t("courseReference").replace("{id}", id)}
        {date && <> · {t("checkedOn")} <time dateTime={date}>{date}</time></>}
      </p>
      {descriptionBasis && <p>{descriptionBasis}</p>}
      {listedLinks.length > 0 && <ul className="programme-fee-sources">
        {listedLinks.map(([label, href]) => <li key={label}><a href={href}>{label}</a></li>)}
      </ul>}
      {feeComparisons?.map((comparison, index) => (
        <div key={index}>
          <dl className="programme-fee-lines">
            <div>
              <dt>
                {t("feeScheduleAmount")}
                {comparison.driveYear ? ` (${comparison.driveYear})` : ""}
              </dt>
              <dd>{formatMoney(comparison.driveAmount)}</dd>
            </div>
            <div>
              <dt>
                {t("officialSiteAmount")}
                {comparison.officialYear ? ` (${comparison.officialYear})` : ` ${t("yearUnconfirmedParen")}`}
              </dt>
              <dd>{formatMoney(comparison.officialAmount)}</dd>
            </div>
          </dl>
          {comparison.driveBasis && <p><strong>{t("feeSchedule")}</strong> · {comparison.driveBasis}</p>}
          {comparison.officialBasis && <p><strong>{t("officialSite")}</strong> · {comparison.officialBasis}</p>}
          {comparison.note && <p>{comparison.note}</p>}
          {comparison.officialUrl && /^https:\/\//i.test(comparison.officialUrl) &&
            <p><a className="programme-fee-link" href={comparison.officialUrl}>{t("officialFeeComparisonSource")}</a></p>}
        </div>
      ))}
    </section>
  );
}
