import { CourseStructure } from "@/components/CourseStructure";
import { readCourseStructure } from "@/lib/courseStructure";
import { notFound } from "next/navigation";
import Link from "next/link";
import { CourseCurriculumTabs } from "@/components/CourseCurriculumTabs";
import { createPublicClient } from "@/lib/supabase/server";
import { CDN } from "@/lib/cdn";
import { getLocale } from "@/lib/i18n/locale";
import { pickLocalizedFields } from "@/lib/i18n/cms";
import { CMS_I18N_FIELDS } from "@/lib/admin/cmsFields";
import { CatalogueProgrammeFees, CourseFeeBreakdown } from "@/components/CatalogueProgrammeFees";
import { CatalogueProgrammeNotes } from "@/components/CatalogueProgrammeNotes";
import { CoursePtptnFees } from "@/components/CoursePtptnFees";
import { catalogueMetadata } from "@/lib/programmeCatalogue";
import { readProgrammeSourceDetails } from "@/lib/programmeSourceDetails";
import { ProgrammeSourceDetails } from "@/components/ProgrammeSourceDetails";
import { ptptnInstitution, ptptnStudyMode } from "@/lib/pathwayPtptn";
import { COURSE_LEVELS } from "@/lib/admin/constants";
import { getDictionary, translate } from "@/lib/i18n/dictionaries";
import { formatMoney } from "@/lib/money";
import "../../public-detail.css";
import "./course-detail.css";

type Params = { url: string };



export default async function CourseDetailsPage({ params }: { params: Promise<Params> }) {
  const { url } = await params;
  const supabase = createPublicClient();
  const locale = await getLocale();
  const dict = await getDictionary(locale);
  const t = (key: string) => translate(dict, key);

  // Fetch course with university info via join
  let { data: rawCourse } = await supabase
    .from("courses")
    .select("*")
    .eq("c_url_code", url)
    .eq("c_status", 1)
    .single();

  // University cards also link by ID when an imported course has no URL code.
  if (!rawCourse && /^\d+$/.test(url)) {
    const { data } = await supabase.from("courses").select("*").eq("c_id", Number(url)).eq("c_status", 1).single();
    rawCourse = data;
  }
  if (!rawCourse) notFound();

  const catalogue = catalogueMetadata(rawCourse.i18n);
  const course = pickLocalizedFields(rawCourse, CMS_I18N_FIELDS.course, locale);

  const [{ data: rawUni }, { data: fees }, { data: scholarshipRows }] = await Promise.all([
    supabase.from("universities")
      .select("u_id,u_url_code,u_name,u_logo,u_desc,u_type,u_country,i18n")
      .eq("u_status", 1).eq("u_id", course.c_uni).single(),
    supabase.from("course_fees").select("cf_name,cf_amount")
      .eq("cf_c_id", course.c_id).eq("cf_status", 1),
    supabase.from("scholarships").select("s_id,s_url_code,s_title,s_level_id,s_study_field,i18n")
      .eq("s_status", 1).or(`s_uni_id.eq.${Number(course.c_uni)},s_is_corporate.eq.1`),
  ]);

  const uni = rawUni ? pickLocalizedFields(rawUni, CMS_I18N_FIELDS.university, locale) : null;

  const amount = Number(course.c_amount) || 0;
  const feeLines = (fees || []).map((fee) => ({ label: fee.cf_name, amount: Number(fee.cf_amount) }))
    .filter((fee) => Number.isFinite(fee.amount));
  const itemisedTotal = amount + feeLines.reduce((sum, fee) => sum + fee.amount, 0);
  const feeKind = catalogue?.text("feeKind");
  const feeSource = catalogue?.link("feeSource");
  // This source publishes one-time and trimester charges separately from programme tuition.
  const mmuPublishedFees = feeSource?.replace(/\/$/, "") === "https://www.mmu.edu.my/fee-structure";
  const totalFees = !catalogue || feeKind === "tuition" || mmuPublishedFees ? itemisedTotal : amount;
  const country = Number(rawUni?.u_country);
  const durationLabel = catalogue?.text("duration") ?? "";
  const ptptnCourse = {
    level: course.c_level,
    title: rawCourse.c_name,
    institution: ptptnInstitution(Number(rawUni?.u_type), catalogueMetadata(rawUni?.i18n)?.key),
    institutionName: rawUni?.u_name ?? "",
    domestic: country > 0 ? country === 129 : null,
    months: Number(course.c_duration),
  };
  const studyRoute = [rawCourse.c_name, catalogue?.text("level"), durationLabel, catalogue?.text("campus")].join(" ");
  const mixedLocations = /\b(?:twinning|overseas|abroad|degree transfer|dual campus)\b|\b[1-4]\s*\+\s*[1-4]\b/i.test(studyRoute);
  const mixedModes = /\b(?:full[- ]time|sepenuh masa)\b/i.test(studyRoute) &&
    /\b(?:part[- ]time|separuh masa|pjj|epjj|odl|distance learning)\b/i.test(studyRoute);
  // Imported totals already use the published basis. Some itemised charges are included in that figure.
  const ptptnListedFees = !mixedLocations && !mixedModes && amount > 0 &&
    !mmuPublishedFees &&
    (!catalogue || (catalogue.text("studentCategory") === "Malaysian" && catalogue.options().length === 0))
    ? totalFees
    : undefined;

  const matches = (value: unknown, id: unknown) => {
    const ids = String(value || "").split(",").map((item) => item.trim()).filter(Boolean);
    return ids.length === 0 || ids.includes(String(id));
  };
  const scholarships = (scholarshipRows || [])
    .filter((scholarship) => matches(scholarship.s_level_id, course.c_level) && matches(scholarship.s_study_field, course.c_sub_cat))
    .map((scholarship) => pickLocalizedFields(scholarship, CMS_I18N_FIELDS.scholarship, locale));

  const { data: discounts } = scholarships.length && amount > 0 && !catalogue?.options().length
    ? await supabase.from("scholarship_discount")
        .select("sd_s_id,sd_percentage,sd_amt,sd_is_amt,sd_is_manual")
        .eq("sd_status", 1)
        .in("sd_s_id", scholarships.map((scholarship) => scholarship.s_id))
    : { data: [] };
  // Compare fixed awards and percentages on the same tuition basis; awards do not stack.
  const tuition = catalogue ? catalogue.amount("tuition") ?? (feeKind === "tuition" ? amount : 0) : amount;
  const awards = (discounts || []).filter((discount) => !Number(discount.sd_is_manual)).flatMap((discount) => {
    const value = Number(discount.sd_is_amt)
      ? Number(discount.sd_amt)
      : tuition * Math.min(100, Number(discount.sd_percentage)) / 100;
    return Number.isFinite(value) && value > 0 ? [{ id: discount.sd_s_id, value: Math.min(totalFees, Math.round(value * 100) / 100) }] : [];
  });
  const scholarshipOffers = scholarships.flatMap((scholarship) => {
    const value = awards.reduce((max, award) => award.id === scholarship.s_id ? Math.max(max, award.value) : max, 0);
    return value > 0 ? [{ scholarship, value }] : [];
  }).sort((a, b) => b.value - a.value);
  const [bestOffer, ...otherOffers] = scholarshipOffers;
  const scholarshipDeduction = bestOffer?.value ?? 0;
  const awardLink = (scholarship: (typeof scholarships)[number]) => scholarship.s_url_code
    ? <Link href={`/scholarship/${scholarship.s_url_code}`}>{scholarship.s_title}</Link>
    : scholarship.s_title;
  const award = bestOffer ? awardLink(bestOffer.scholarship) : undefined;
  const ptptnMode = ptptnStudyMode(ptptnCourse.title, durationLabel);
  const funding = (
    <>
      {award && <p className="course-award-note">{t("scholarshipEligibilityNote")}</p>}
      {otherOffers.length > 0 && (
        <section className="course-info-section course-other-awards">
          <h3>{t("courseOtherScholarships")}</h3>
          <dl className="course-fee-breakdown">
            {otherOffers.map(({ scholarship, value }) => (
              <div key={scholarship.s_id}><dt>{awardLink(scholarship)}</dt><dd>{formatMoney(value)}</dd></div>
            ))}
          </dl>
        </section>
      )}
      {Number(course.c_is_malaysian) !== 0 &&
        <CoursePtptnFees course={ptptnCourse} mode={ptptnMode} listedFees={scholarshipDeduction > 0 ? undefined : ptptnListedFees} />}
    </>
  );

  const monthKeys = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
  const intakeStr = String(course.c_intake || "").split(",").map((value) => {
    const month = Number(value.trim());
    return month >= 1 && month <= 12 ? t(monthKeys[month - 1]) : value.trim();
  }).filter(Boolean).join(", ");
  const durationYears = Number(course.c_duration || 0) / 12;
  const duration = durationYears > 0
    ? `${new Intl.NumberFormat(locale === "ch" ? "zh" : locale === "bm" ? "ms" : "en", { maximumFractionDigits: 1 }).format(durationYears)} ${t(durationYears === 1 ? "yearSingular" : "years")}`
    : t("courseUnconfirmed");
  const structure = readCourseStructure(rawCourse.i18n);
  const curriculum = [
    { title: t("core"), html: course.c_core || "" },
    { title: t("elective"), html: course.c_elective || "" },
    { title: t("others"), html: course.c_other || "" },
  ].filter((section) => section.html.trim());

  const importedSource = readProgrammeSourceDetails(rawCourse.i18n);
  const universityUrl = uni ? `/university/${uni.u_url_code || uni.u_id}` : undefined;
  const programmeSource = catalogue?.link("officialProgramme");
  const official = programmeSource && programmeSource.replace(/\/$/, "") !== feeSource?.replace(/\/$/, "") ? programmeSource : "";
  const courseCode = course.c_url_code || course.c_id;
  const entryText = String(course.c_entry_req || "").replace(/<[^>]*>/g, "").trim();
  const hasEntryDetails = Boolean(entryText) && !/^(?:Refer to the linked official programme page|Not located in extracted sources)/i.test(entryText);
  const outline = String(course.c_outline || "").trim();
  const hasOutline = Boolean(outline) && !/Detailed description requires the linked course source/i.test(outline);
  const importedOutline = catalogue?.text("outline").replace(/\s*Full module lists in Curriculum.*$/i, "").trim();
  const outlineSummary = importedOutline && !/^(?:Not located|Not available|See (?:the )?linked)/i.test(importedOutline) ? importedOutline : "";
  const hasStructure = structure.enabled || curriculum.length > 0;
  const intake = catalogue?.text("intakes");
  const internship = catalogue?.text("internship");
  const campus = catalogue?.text("campus");
  const facts = [
    { label: t("level"), value: catalogue?.text("level") || COURSE_LEVELS[course.c_level] || course.c_award },
    { label: t("durationOfStudies"), value: catalogue?.text("duration") || duration },
    { label: t("intake"), value: intake?.startsWith("Programme dates not assigned.") ? t("courseUnconfirmed") : intake || intakeStr || t("courseUnconfirmed") },
    { label: t("courseCampus"), value: campus },
    { label: t("award"), value: course.c_award !== catalogue?.text("level") && course.c_award !== COURSE_LEVELS[course.c_level] ? course.c_award : "" },
    { label: t("internship"), value: internship && !/^(?:Not listed|Unlisted)/i.test(internship)
      ? internship : !catalogue && course.c_has_internship ? `${course.c_internship_duration || ""} ${t("monthsWord")}`.trim() : "" },
  ].filter((fact) => fact.value);

  return (
    <main className="public-detail course-detail">
      <div className="public-detail-frame course-detail-frame">
        <nav className="public-detail-breadcrumb" aria-label={t("courses")}>
          <Link href="/explore/course">{t("courses")}</Link>
          {uni && universityUrl && <><span aria-hidden="true">/</span><Link href={universityUrl}>{uni.u_name}</Link></>}
        </nav>
        <header className="course-cover" id="course-overview">
          <div className="course-cover-heading">
            <h1>{course.c_name}</h1>
            {uni?.u_logo && (
              <div className="public-detail-logo course-university-logo">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`${CDN}/images/university/logo/${uni.u_logo}`} alt={uni.u_name} width={96} height={96} />
              </div>
            )}
          </div>
          {facts.length > 0 && <dl className="course-quick-facts">
            {facts.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>}
        </header>

        <div className="course-detail-grid">
          <section className="course-sheet course-admissions" id="course-admissions" aria-labelledby="course-admissions-heading">
            <h2 id="course-admissions-heading">{t("entryRequirements")}</h2>
            {hasEntryDetails ? <div className="edu-rich-text" dangerouslySetInnerHTML={{ __html: course.c_entry_req }} /> :
              <p>{t(official ? "courseEntryOfficial" : "courseEntryConfirm")}</p>}
            {official && <a className="public-detail-primary course-detail-button-primary" href={official}>{t("courseOfficialProgramme")}</a>}
            {!official && !hasEntryDetails &&
              <Link href={`/consult-counsellor/${courseCode}`} className="public-detail-primary course-detail-button-primary">{t("courseAskAboutEntry")}</Link>}
          </section>

          <aside className="course-cost-column" aria-labelledby="course-fees-heading">
            <section id="programme-fees" className="course-cost-sheet">
              <h2 id="course-fees-heading">{t("courseFeesAndFunding")}</h2>
              {catalogue ? (
                <CatalogueProgrammeFees catalogue={catalogue} amount={amount} total={totalFees} fees={feeLines} discount={scholarshipDeduction} award={award} hasAdditionalMmuCharges={mmuPublishedFees} t={t}>
                  {funding}
                </CatalogueProgrammeFees>
              ) : (
                <>
                  {amount > 0 ? <CourseFeeBreakdown lines={[{ label: t("tuitionFees"), amount }, ...feeLines]} total={totalFees} discount={scholarshipDeduction} award={award} t={t} />
                    : <p>{t("contactForFees")}</p>}
                  {funding}
                </>
              )}
              <div className="course-apply">
                <Link href={`/course-application/${courseCode}`} className="public-detail-primary course-detail-button-primary">{t("applyNowUncap")}</Link>
                {(official || hasEntryDetails) && <Link href={`/consult-counsellor/${courseCode}`} className="course-help-link">{t("consultOurCounsellor")}</Link>}
              </div>
            </section>
          </aside>

          <div className="course-more">
            {(hasOutline || outlineSummary) && <section id="course-outline" className="course-sheet">
              <h2>{t("programmeOutline")}</h2>
              {hasOutline ? <div className="edu-rich-text" dangerouslySetInnerHTML={{ __html: outline }} /> : <p>{outlineSummary}</p>}
            </section>}
            {hasStructure && <section id="course-curriculum" className="course-sheet"><h2>{t("courseStructure")}</h2>
              {structure.enabled ? <CourseStructure structure={structure} locale={locale} /> : <CourseCurriculumTabs sections={curriculum} />}
            </section>}
            <div className="course-reference-stack">
              {catalogue && <CatalogueProgrammeNotes catalogue={catalogue} universityUrl={universityUrl} t={t} />}
              {catalogue && importedSource && <ProgrammeSourceDetails id={catalogue.key} record={importedSource} />}
              {uni?.u_desc && (
                <section className="course-info-section">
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
