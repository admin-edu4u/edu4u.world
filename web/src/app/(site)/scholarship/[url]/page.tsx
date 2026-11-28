import Link from "next/link";
import { notFound } from "next/navigation";
import { createPublicClient } from "@/lib/supabase/server";
import { CDN } from "@/lib/cdn";
import { getLocale } from "@/lib/i18n/locale";
import { pickLocalizedFields } from "@/lib/i18n/cms";
import { CMS_I18N_FIELDS } from "@/lib/admin/cmsFields";
import { formatMoney } from "@/lib/money";
import { catalogueMetadata } from "@/lib/programmeCatalogue";
import { getDictionary, translate } from "@/lib/i18n/dictionaries";
import "../../public-detail.css";
import "./scholarship-detail.css";

type Params = { url: string };

/** Import script marker for max award caps. Not a real course/grade tier. */
const IMPORT_AWARD_MAX_DESC = "workbook-award-max";

function isImportAwardMaxRow(discount: { sd_desc?: string | null }) {
  return String(discount.sd_desc || "").trim() === IMPORT_AWARD_MAX_DESC;
}

function displayDiscountDesc(desc: string | null | undefined) {
  const value = String(desc || "").trim();
  if (value.startsWith("workbook-tier|")) return value.slice("workbook-tier|".length);
  if (value.startsWith("workbook-tier:")) return value.slice("workbook-tier:".length);
  return value;
}

function hasContent(html: unknown): boolean {
  return typeof html === "string" && Boolean(
    html.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/[\s—–-]/g, ""),
  );
}

function isSourceLimitationText(html: unknown): boolean {
  if (typeof html !== "string") return false;
  const text = html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  return /\b(?:source|eligibility not established|year \/ intake limitation)\b/i.test(text)
    && text.length < 160;
}

function isImportedDocumentText(html: unknown): boolean {
  if (typeof html !== "string") return false;
  const text = html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  return text.length > 180 && (
    /\bcontents\b/i.test(text)
    || /\bSCHOLARSHIP\s+\d+/i.test(text)
    || /\bpage\s*\(?\d+\)?/i.test(text)
  );
}

function displayScholarshipName(title: string) {
  return title
    .replace(/\.(pdf|docx?)$/i, "")
    .replace(/_+/g, " ")
    .replace(/\s*page\s*\(\d+\)/gi, "")
    .replace(/\s*\(\d+\)\s*$/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

// Imported criteria use bold qualification names followed by concatenated awards.
// Only restructure that exact format; preserve other rich text unchanged.
function qualificationGroups(html: string): { title: string; awards: string[] }[] | null {
  const rows = html.split(/<br\s*\/?\s*>/i).filter((row) => row.trim());
  const groups: { title: string; awards: string[] }[] = [];
  for (const row of rows) {
    const match = row.match(/^\s*<strong>([^<>]+)<\/strong>([^<>]+)\s*$/i);
    if (!match) return null;
    const body = match[2].trim();
    const awards: string[] = [];
    let start = 0;
    for (const amount of body.matchAll(/RM\s*[\d,]+(?:\.\d{2})?(?:\s+per year)?/gi)) {
      const end = amount.index! + amount[0].length;
      const award = body.slice(start, end).trim();
      if (!award.includes("=")) return null;
      awards.push(award);
      start = end;
    }
    if (!awards.length || body.slice(start).trim()) return null;
    groups.push({ title: match[1], awards });
  }
  return groups.length ? groups : null;
}

export default async function ScholarshipPage({ params }: { params: Promise<Params> }) {
  const { url } = await params;
  const supabase = createPublicClient();
  const locale = await getLocale();
  const dict = await getDictionary(locale);
  const t = (key: string) => translate(dict, key);

  let { data: scholarship } = await supabase
    .from("scholarships")
    .select("*")
    .eq("s_url_code", url)
    .eq("s_status", 1)
    .maybeSingle();

  // University/explore cards fall back to s_id when s_url_code is missing.
  if (!scholarship && /^\d+$/.test(url)) {
    const { data } = await supabase
      .from("scholarships")
      .select("*")
      .eq("s_id", Number(url))
      .eq("s_status", 1)
      .maybeSingle();
    scholarship = data;
  }

  if (!scholarship) notFound();
  const importedAward = catalogueMetadata(scholarship.i18n);

  scholarship = pickLocalizedFields(scholarship, CMS_I18N_FIELDS.scholarship, locale);

  const { data: rawUni } =
    scholarship.s_uni_id && scholarship.s_uni_id !== 0
      ? await supabase
          .from("universities")
          .select("u_id,u_url_code,u_name,u_logo,u_addr,u_desc,i18n")
          .eq("u_status", 1)
          .eq("u_id", scholarship.s_uni_id)
          .single()
      : { data: null };

  const uni = rawUni ? pickLocalizedFields(rawUni, CMS_I18N_FIELDS.university, locale) : null;

  const { data: discounts } = await supabase
    .from("scholarship_discount")
    .select("*")
    .eq("sd_s_id", scholarship.s_id)
    .eq("sd_status", 1)
    .order("sd_level_id");

  let maxDiscount = "";
  if (discounts && discounts.length > 0) {
    const maxPct = Math.max(...discounts.map((d) => d.sd_percentage || 0));
    const maxAmt = Math.max(...discounts.map((d) => d.sd_amt || 0));
    const parts = [
      maxPct > 0 ? `${maxPct}%` : "",
      maxAmt > 0 ? formatMoney(maxAmt).replace(/\.00$/, "") : "",
    ].filter(Boolean);
    maxDiscount = parts.join(" or ");
  }

  const logo = scholarship.s_is_corporate
    ? scholarship.s_c_logo
      ? scholarship.s_c_logo.includes("/")
        ? `${CDN}/images/${scholarship.s_c_logo}`
        : `${CDN}/images/scholarships/${scholarship.s_c_logo}`
      : null
    : uni?.u_logo
      ? `${CDN}/images/university/logo/${uni.u_logo}`
      : null;

  const entityName = scholarship.s_is_corporate
    ? scholarship.s_c_name
    : uni?.u_name || "";

  const levelIds = scholarship.s_level_id
    ? String(scholarship.s_level_id).split(",").map((s: string) => s.trim()).filter(Boolean)
    : [];

  // Match catalogue level ids used by workbook imports.
  const levelMap: Record<string, string> = {
    "1": t("exploreLevelFoundation"),
    "2": t("levelPreU"),
    "3": t("exploreLevelDiploma"),
    "4": t("levelBachelors"),
    "5": t("exploreLevelMasters"),
    "6": t("exploreLevelPhd"),
    "7": t("levelProfessional"),
  };

  const selectedFields = new Set(
    String(scholarship.s_study_field || "").split(",").map((id) => id.trim()).filter(Boolean),
  );
  const { data: rawFields } = await supabase
    .from("sub_cats")
    .select("sc_id,sc_name,i18n")
    .eq("sc_status", 1)
    .order("sc_name");
  const fields = [...new Set(
    (rawFields || [])
      .filter((field) => selectedFields.has(String(field.sc_id)))
      .map((field) => pickLocalizedFields(field, CMS_I18N_FIELDS.subCat, locale).sc_name)
      .filter(Boolean),
  )] as string[];
  const levels = levelIds.map((id) => levelMap[id]).filter(Boolean);
  const markedAllFields = Boolean(
    scholarship.i18n
    && typeof scholarship.i18n === "object"
    && !Array.isArray(scholarship.i18n)
    && (scholarship.i18n as { catalogue?: { allFields?: boolean } }).catalogue?.allFields,
  );

  const importedHighlights = !importedAward && isImportedDocumentText(scholarship.s_highlights);
  const importedDetails = !importedAward && isImportedDocumentText(scholarship.s_details);
  const cleanHighlights = importedHighlights || isSourceLimitationText(scholarship.s_highlights)
    ? ""
    : scholarship.s_highlights;
  const cleanDetails = importedDetails ? (uni?.u_desc || "") : scholarship.s_details;

  const sections = [
    { key: "criteria", html: scholarship.s_criteria, label: t("criteria") },
    { key: "highlights", html: cleanHighlights, label: t("highlights") },
    { key: "award", html: scholarship.s_award, label: t("award") },
    { key: "howToApply", html: scholarship.s_application, label: t("howToApply") },
    {
      key: "details",
      html: cleanDetails,
      label: importedAward ? t("requirements") : t("details"),
    },
  ].filter((section) => hasContent(section.html));

  const criteriaGroups = qualificationGroups(scholarship.s_criteria || "");
  // Show only real course/grade tiers. workbook-award-max rows are import
  // summary caps used for "up to" amounts, not table rows.
  const detailedDiscounts = (discounts || []).filter((discount) =>
    !isImportAwardMaxRow(discount)
    && (
      hasContent(discount.sd_desc)
      || (hasContent(String(discount.sd_grade ?? "")) && String(discount.sd_grade).trim() !== "0")
      || Number(discount.sd_count) > 0
    ),
  );

  const universityUrl = uni ? `/university/${uni.u_url_code || uni.u_id}` : undefined;
  const title = displayScholarshipName(scholarship.s_title || "");
  const applicableLabel = fields.length
    ? fields.join(", ")
    : markedAllFields
      ? t("exploreAllFields")
      : "";

  const facts = [
    { label: t("courseLevel"), value: levels.join(", ") },
    { label: t("applicableFor"), value: applicableLabel },
    { label: t("interviewRequired"), value: scholarship.s_has_interview === 1 ? t("yes") : t("no") },
  ].filter((fact) => fact.value);

  return (
    <main className="public-detail scholarship-detail">
      <div className="public-detail-frame scholarship-detail-frame">
        <nav className="public-detail-breadcrumb" aria-label={t("scholarships")}>
          <Link href="/explore/scholarship">{t("scholarships")}</Link>
          {uni && universityUrl && (
            <>
              <span aria-hidden="true">/</span>
              <Link href={universityUrl}>{uni.u_name}</Link>
            </>
          )}
        </nav>

        <header className="scholarship-cover" id="scholarship-overview">
          <div className="scholarship-cover-heading">
            <div className="scholarship-cover-copy">
              <h1>{title}</h1>
              {entityName && (
                universityUrl ? (
                  <p className="scholarship-provider">
                    <Link href={universityUrl}>{entityName}</Link>
                  </p>
                ) : (
                  <p className="scholarship-provider">{entityName}</p>
                )
              )}
            </div>
            {logo && (
              <div className="public-detail-logo scholarship-university-logo">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={logo} alt={entityName || title} width={96} height={96} />
              </div>
            )}
          </div>
          {facts.length > 0 && (
            <dl className="scholarship-quick-facts">
              {facts.map(({ label, value }) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          )}
        </header>

        <div className="scholarship-detail-grid">
          <section className="scholarship-sheet" id="scholarship-eligibility" aria-labelledby="scholarship-eligibility-heading">
            <h2 id="scholarship-eligibility-heading">
              {sections[0]?.label || t("requirements")}
            </h2>
            {sections.length > 0 ? (
              sections[0].key === "criteria" && criteriaGroups ? (
                <div className="scholarship-qualification-groups">
                  {criteriaGroups.map((group) => (
                    <div className="scholarship-qualification" key={group.title}>
                      <h3>{group.title}</h3>
                      <ul>
                        {group.awards.map((award) => {
                          const [grade, ...amount] = award.split("=");
                          return (
                            <li key={award}>
                              <span>{grade.trim()}</span>
                              <strong>{amount.join("=").trim()}</strong>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))}
                </div>
              ) : (
                <div
                  className="edu-rich-text"
                  dangerouslySetInnerHTML={{ __html: sections[0].html as string }}
                />
              )
            ) : (
              <p>{t("scholarshipMatching")}</p>
            )}
          </section>

          <aside className="scholarship-award-column" aria-labelledby="scholarship-award-heading">
            <section id="scholarship-award" className="scholarship-award-sheet">
              <h2 id="scholarship-award-heading">{t("feesWaiver")}</h2>
              {maxDiscount ? (
                <p className="scholarship-award-value">{maxDiscount}</p>
              ) : (
                <p>{t("contactForFees")}</p>
              )}
              {(uni?.u_addr || (fields.length > 0 && !markedAllFields)) && (
                <dl className="scholarship-award-facts">
                  {uni?.u_addr && (
                    <div>
                      <dt>{t("locationLabel")}</dt>
                      <dd>{uni.u_addr}</dd>
                    </div>
                  )}
                  {fields.length > 0 && !markedAllFields && (
                    <div>
                      <dt>{t("fieldOfStudy")}</dt>
                      <dd>
                        <ul className="scholarship-fields">
                          {fields.map((name) => <li key={name}>{name}</li>)}
                        </ul>
                      </dd>
                    </div>
                  )}
                </dl>
              )}
              {scholarship.s_uni_id ? (
                <div className="scholarship-apply">
                  <Link
                    href={`/scholarship-application/${scholarship.s_url_code || scholarship.s_id}`}
                    className="public-detail-primary scholarship-detail-button-primary"
                  >
                    {t("applyScholarship")}
                  </Link>
                </div>
              ) : null}
            </section>
          </aside>

          <div className="scholarship-more">
            {sections.slice(1).map((section) => (
              <section key={section.key} className="scholarship-sheet" id={`scholarship-${section.key}`}>
                <h2>{section.label}</h2>
                {section.key === "criteria" && criteriaGroups ? (
                  <div className="scholarship-qualification-groups">
                    {criteriaGroups.map((group) => (
                      <div className="scholarship-qualification" key={group.title}>
                        <h3>{group.title}</h3>
                        <ul>
                          {group.awards.map((award) => {
                            const [grade, ...amount] = award.split("=");
                            return (
                              <li key={award}>
                                <span>{grade.trim()}</span>
                                <strong>{amount.join("=").trim()}</strong>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="edu-rich-text" dangerouslySetInnerHTML={{ __html: section.html as string }} />
                )}
              </section>
            ))}

            {detailedDiscounts.length > 0 && (
              <section className="scholarship-sheet" id="scholarship-amount">
                <h2>{t("scholarshipAmount")}</h2>
                <div className="scholarship-awards-table" tabIndex={0} role="region" aria-label={t("scholarshipAmount")}>
                  <table>
                    <thead>
                      <tr>
                        <th>{t("course")}</th>
                        <th>{t("grade")}</th>
                        <th>{t("scholarshipAmount")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detailedDiscounts.map((discount) => (
                        <tr key={discount.sd_id}>
                          <td>{displayDiscountDesc(discount.sd_desc) || "—"}</td>
                          <td>
                            {discount.sd_is_above ? "≥ " : ""}
                            {discount.sd_grade}
                            {discount.sd_count > 0 ? ` (min ${discount.sd_count})` : ""}
                          </td>
                          <td>
                            {discount.sd_is_amt
                              ? formatMoney(discount.sd_amt)
                              : `${discount.sd_percentage}%`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            <div className="scholarship-reference-stack">
              {uni?.u_desc && (
                <section className="scholarship-info-section">
                  <h2>{t("aboutUniversity")} · {uni.u_name}</h2>
                  <p>{uni.u_desc}</p>
                </section>
              )}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
