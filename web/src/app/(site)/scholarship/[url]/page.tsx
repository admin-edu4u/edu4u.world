import { Medal, MapPin, GraduationCap, BookOpen } from "@phosphor-icons/react/dist/ssr";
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

type Params = { url: string };

function hasContent(html: unknown): boolean {
  return typeof html === "string" && Boolean(html.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/[\s—–-]/g, ""));
}

function isImportedDocumentText(html: unknown): boolean {
  if (typeof html !== "string") return false;
  const text = html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  return text.length > 180 && (/\bcontents\b/i.test(text) || /\bSCHOLARSHIP\s+\d+/i.test(text) || /\bpage\s*\(?\d+\)?/i.test(text));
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

  if (!scholarship) notFound();
  const importedAward = catalogueMetadata(scholarship.i18n);
  const sourceYear = importedAward?.amount("year");
  const sourceLimitation = importedAward?.text("limitation");

  scholarship = pickLocalizedFields(scholarship, CMS_I18N_FIELDS.scholarship, locale);

  // Fetch university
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

  // Fetch discount tiers
  const { data: discounts } = await supabase
    .from("scholarship_discount")
    .select("*")
    .eq("sd_s_id", scholarship.s_id)
    .eq("sd_status", 1)
    .order("sd_level_id");

  // Max discount
  let maxDiscount = "";
  if (discounts && discounts.length > 0) {
    const maxPct = Math.max(...discounts.map((d) => d.sd_percentage || 0));
    const maxAmt = Math.max(...discounts.map((d) => d.sd_amt || 0));
    if (maxPct > 0) maxDiscount = `${maxPct}%`;
    else if (maxAmt > 0) maxDiscount = formatMoney(maxAmt);
  }

  const logo = scholarship.s_is_corporate
    ? scholarship.s_c_logo
      ? `${CDN}/images/corporate/${scholarship.s_c_logo}`
      : null
    : uni?.u_logo
    ? `${CDN}/images/university/logo/${uni.u_logo}`
    : null;

  const entityName = scholarship.s_is_corporate
    ? scholarship.s_c_name
    : uni?.u_name || "";

  const levelIds: string[] = scholarship.s_level_id
    ? String(scholarship.s_level_id)
        .split(",")
        .map((s: string) => s.trim())
        .filter(Boolean)
    : [];

  const levelMap: Record<string, string> = {
    "1": "Foundation / Pre-U",
    "2": "Diploma",
    "3": "Advanced Diploma",
    "4": "Degree",
    "5": "Masters",
    "6": "PhD",
    "7": "Professional",
  };

  const selectedFields = new Set(String(scholarship.s_study_field || "").split(",").map((id) => id.trim()).filter(Boolean));
  const { data: rawFields } = await supabase.from("sub_cats").select("sc_id,sc_name,i18n").eq("sc_status", 1).order("sc_name");
  const fields = [...new Set((rawFields || []).filter((field) => selectedFields.has(String(field.sc_id))).map((field) => pickLocalizedFields(field, CMS_I18N_FIELDS.subCat, locale).sc_name).filter(Boolean))] as string[];
  const levels = levelIds.map((id) => levelMap[id]).filter(Boolean);
  const importedHighlights = !importedAward && isImportedDocumentText(scholarship.s_highlights);
  const importedDetails = !importedAward && isImportedDocumentText(scholarship.s_details);
  const cleanHighlights = importedHighlights
    ? `<ul><li>${maxDiscount ? `${t("awardsUpTo")}: ${maxDiscount}` : t("scholarshipMatching")}</li>${levels.length ? `<li>${t("courseLevel")}: ${levels.join(", ")}</li>` : ""}${fields.length ? `<li>${t("fieldOfStudy")}: ${fields.join(", ")}</li>` : ""}</ul>`
    : scholarship.s_highlights;
  const cleanDetails = importedDetails ? (uni?.u_desc || "") : scholarship.s_details;
  const sections = [
    { key: "criteria", html: scholarship.s_criteria, label: "" },
    { key: "highlights", html: cleanHighlights, label: "" },
    { key: "award", html: scholarship.s_award, label: "" },
    { key: "howToApply", html: scholarship.s_application, label: "" },
    { key: "details", html: cleanDetails, label: importedAward ? "Detailed eligibility, amount and conditions" : "details" },
  ].filter((section) => hasContent(section.html));
  const criteriaGroups = qualificationGroups(scholarship.s_criteria || "");
  const detailedDiscounts = (discounts || []).filter((discount) => hasContent(discount.sd_desc) || (hasContent(String(discount.sd_grade ?? "")) && String(discount.sd_grade).trim() !== "0") || Number(discount.sd_count) > 0);

  return (
    <main className="edu-detail edu-scholarship-detail scholarship-page mw-1200 mx-auto">
      <header className="scholarship-heading">
        {logo ? <img src={logo} className="scholarship-logo" alt={entityName} width={88} height={88} />
          : <div className="scholarship-logo scholarship-logo-placeholder" aria-hidden="true"><GraduationCap size={36} /></div>}
        <div className="scholarship-heading-copy">
          <span className="scholarship-eyebrow">Scholarship opportunity</span>
          {entityName && <p className="scholarship-provider">{entityName}</p>}
          <h1>{scholarship.s_title}</h1>
          {sourceYear && <p className="scholarship-provider">Award source year {sourceYear}</p>}
          {sourceLimitation && <p className="scholarship-provider scholarship-source-limitation">{sourceLimitation}</p>}
        </div>
      </header>
      <div className="scholarship-layout">
        <aside className="scholarship-summary">
          {maxDiscount && <div className="scholarship-award">
            <Medal size={28} weight="light" aria-hidden="true" />
            <div><span>{t("awardsUpTo")}</span><strong>{maxDiscount}</strong></div>
          </div>}
          <dl className="scholarship-facts">
            {uni?.u_addr && <div><dt><MapPin size={20} aria-hidden="true" />{t("locationLabel")}</dt><dd>{uni.u_addr}</dd></div>}
            {levels.length > 0 && <div><dt><GraduationCap size={20} aria-hidden="true" />{t("courseLevel")}</dt><dd>{levels.join(", ")}</dd></div>}
            {fields.length > 0 && <div><dt><BookOpen size={20} aria-hidden="true" />{t("fieldOfStudy")}</dt><dd>
              {fields.length > 8 ? <details className="scholarship-field-list"><summary>{t("fieldOfStudy")} ({fields.length})</summary><ul>{fields.map((name) => <li key={name}>{name}</li>)}</ul></details>
                : <ul className="scholarship-fields">{fields.map((name) => <li key={name}>{name}</li>)}</ul>}
            </dd></div>}
          </dl>
          {uni && <Link href={`/university/${uni.u_url_code || uni.u_id}`} className="scholarship-university-link">{t("viewUniversity")} <span aria-hidden="true">↗</span></Link>}
        </aside>
        <div className="scholarship-content">
          <p className="scholarship-content-intro">Explore the eligibility, award information, and application details for this opportunity.</p>
          {sections.map((section) => <section key={section.key} className="scholarship-section" id={`scholarship-${section.key}`}>
            <h2>{section.label || t(section.key)}</h2>
            {section.key === "criteria" && criteriaGroups ? <div className="scholarship-qualification-groups">
              {criteriaGroups.map((group) => <div className="scholarship-qualification" key={group.title}>
                <h3>{group.title}</h3>
                <ul>{group.awards.map((award) => {
                  const [grade, ...amount] = award.split("=");
                  return <li key={award}><span>{grade.trim()}</span><strong>{amount.join("=").trim()}</strong></li>;
                })}</ul>
              </div>)}
            </div> : <div className="edu-rich-text" dangerouslySetInnerHTML={{ __html: section.html }} />}
          </section>)}
          {detailedDiscounts.length > 0 && <section className="scholarship-section">
            <h2>{t("scholarshipAmount")}</h2>
            <div className="scholarship-awards-table" tabIndex={0} role="region" aria-label={t("scholarshipAmount")}>
              <table><thead><tr><th>{t("course")}</th><th>{t("grade")}</th><th>{t("scholarshipAmount")}</th></tr></thead>
                <tbody>{detailedDiscounts.map((discount) => <tr key={discount.sd_id}>
                  <td>{discount.sd_desc || "—"}</td>
                  <td>{discount.sd_is_above ? "≥ " : ""}{discount.sd_grade}{discount.sd_count > 0 ? ` (min ${discount.sd_count})` : ""}</td>
                  <td>{discount.sd_is_amt ? formatMoney(discount.sd_amt) : `${discount.sd_percentage}%`}</td>
                </tr>)}</tbody>
              </table>
            </div>
          </section>}
        </div>
      </div>
    </main>
  );
}
