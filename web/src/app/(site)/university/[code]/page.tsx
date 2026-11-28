import { notFound } from "next/navigation";
import Link from "next/link";
import { UniversityGallery } from "@/components/UniversityGallery";
import { createPublicClient } from "@/lib/supabase/server";
import { CDN } from "@/lib/cdn";
import { getLocale } from "@/lib/i18n/locale";
import { pickLocalizedFields } from "@/lib/i18n/cms";
import { CMS_I18N_FIELDS } from "@/lib/admin/cmsFields";
import { catalogueFeeSummary, catalogueMetadata, readIntakeCalendar } from "@/lib/programmeCatalogue";
import { COURSE_LEVELS } from "@/lib/admin/constants";
import { getDictionary, translate } from "@/lib/i18n/dictionaries";
import { formatUniversityLocation, universityCountryName } from "@/lib/universityLocation";
import "../../public-detail.css";
import "./university-detail.css";

type Params = { code: string };

export default async function UniversityPage({ params }: { params: Promise<Params> }) {
  const [{ code }, locale] = await Promise.all([params, getLocale()]);
  const supabase = createPublicClient();
  const dict = await getDictionary(locale);
  const t = (key: string) => translate(dict, key);

  const { data: byCode } = await supabase.from("universities").select("*").eq("u_url_code", code).eq("u_status", 1).single();
  let rawUniversity = byCode;
  if (!rawUniversity && /^\d+$/.test(code)) {
    const { data } = await supabase.from("universities").select("*").eq("u_id", Number(code)).eq("u_status", 1).single();
    rawUniversity = data;
  }
  if (!rawUniversity) notFound();

  const uni = pickLocalizedFields(rawUniversity, CMS_I18N_FIELDS.university, locale);
  const catalogue = catalogueMetadata(uni.i18n);
  const website = catalogue?.link("website");
  const feeScheduleCount = catalogue?.amount("feeScheduleCount");
  const [{ data: intakeRows }, { data: rawCourses }, { data: rawScholarships }, { data: stateRow }] = await Promise.all([
    catalogue ? supabase.from("university_intakes")
      .select("ui_id,ui_month").eq("ui_uni_id", uni.u_id).eq("ui_level_id", 0).eq("ui_status", 1).order("ui_id")
      : { data: null },
    supabase.from("courses")
      .select("c_id,c_url_code,c_name,c_level,c_duration,c_award,c_amount,i18n")
      .eq("c_uni", uni.u_id).eq("c_status", 1).order("c_name").order("c_id"),
    supabase.from("scholarships")
      .select("s_id,s_url_code,s_title,s_level_id,i18n")
      .eq("s_uni_id", uni.u_id).eq("s_status", 1).order("s_title"),
    uni.u_state
      ? supabase.from("states").select("state_name").eq("state_id", uni.u_state).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const locationLabel = formatUniversityLocation(stateRow?.state_name, universityCountryName(uni.u_country, t));

  const calendars = (intakeRows ?? []).flatMap((row) => {
    const calendar = readIntakeCalendar(row.ui_month);
    return calendar ? [{ id: row.ui_id, ...calendar }] : [];
  }).sort((a, b) => b.year - a.year);
  const courses = (rawCourses ?? []).map((course) => pickLocalizedFields(course, CMS_I18N_FIELDS.course, locale));
  const scholarships = (rawScholarships ?? []).map((award) => pickLocalizedFields(award, CMS_I18N_FIELDS.scholarship, locale));

  let images: string[] = [];
  if (uni.u_img) {
    try {
      const parsed: unknown = JSON.parse(uni.u_img);
      images = Array.isArray(parsed) ? parsed.filter((image): image is string => typeof image === "string" && Boolean(image.trim())) : [uni.u_img];
    } catch {
      images = uni.u_img.split(",").map((image: string) => image.trim()).filter(Boolean);
    }
  }

  const number = new Intl.NumberFormat(locale === "ch" ? "zh" : locale === "bm" ? "ms" : "en-MY");
  const facts = !catalogue ? [
    { label: t("globalRanking"), value: uni.u_has_rank === 1 && uni.u_ranking ? uni.u_ranking : "" },
    { label: t("studentNum"), value: Number(uni.u_student) > 0 ? number.format(Number(uni.u_student)) : "" },
    { label: t("staffRatio"), value: Number(uni.u_staff) > 0 ? number.format(Number(uni.u_staff)) : "" },
    { label: t("foundedYear"), value: uni.u_year },
  ].filter(({ value }) => value) : [];

  return (
    <main className="public-detail university-detail">
      <div className="public-detail-frame">
        <nav className="public-detail-breadcrumb" aria-label={t("uni")}>
          <Link href="/explore/university">{t("uni")}</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{uni.u_name}</span>
        </nav>
        <header className="university-detail-cover">
          <div className="university-detail-cover-copy">
            <h1>{uni.u_name}</h1>
            {locationLabel && <p className="university-detail-location">{locationLabel}</p>}
            {uni.u_addr && <p className="university-detail-address">{uni.u_addr}</p>}
          </div>
          {uni.u_logo && (
            <div className="public-detail-logo">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`${CDN}/images/university/logo/${uni.u_logo}`} alt={uni.u_name} width={96} height={96} />
            </div>
          )}
          {facts.length > 0 && <dl className="university-detail-facts">
            {facts.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>}
        </header>
        {images.length > 0 && (
          <UniversityGallery images={images.map((image) => `${CDN}/images/university/images/${image}`)} name={uni.u_name} />
        )}

        <div className="university-detail-overview">
          <div className="university-detail-overview-copy">
            {uni.u_desc && (
              <section aria-labelledby="university-about-heading">
                <h2 id="university-about-heading">{t("aboutUniversity")} · {uni.u_name}</h2>
                <p className="university-detail-description">{uni.u_desc}</p>
              </section>
            )}
            {calendars.length > 0 && (
              <section id="intake-calendars" aria-labelledby="university-intakes-heading">
                <h2 id="university-intakes-heading">{t("universityIntakeCalendars")}</h2>
                <p className="university-detail-note">{t("universityIntakeNote")}</p>
                {calendars.map(({ id, title, year, text }) => (
                  <details key={id} className="university-intake-calendar">
                    <summary><span>{title.replace(/\.pdf$/i, "").replaceAll("_", " ")}</span><span>{year}</span></summary>
                    <p>{text}</p>
                  </details>
                ))}
              </section>
            )}
          </div>
          <aside className="university-detail-resources" aria-labelledby="university-resources-heading">
            <h2 id="university-resources-heading">{t("universityResources")}</h2>
            {(website || catalogue) && (
              <ul>
                {website && <li><a href={website}>{t("universityOfficialWebsite")}</a></li>}
                {catalogue && <li><Link href={`/university/${encodeURIComponent(uni.u_url_code || code)}/fees`}>
                  {t("universityFeeSchedules")}{feeScheduleCount ? ` (${number.format(feeScheduleCount)})` : ""}
                </Link></li>}
              </ul>
            )}
            <Link href="/visit-campus" className="public-detail-primary">{t("visitTheCampus")}</Link>
          </aside>
        </div>

        <section className="university-detail-directory" aria-labelledby="university-courses-heading">
          <h2 id="university-courses-heading">{t("courses")}</h2>
          {courses.length > 0 ? (
            <ul className="university-course-list university-course-list--cards" role="list">
              {courses.map((course) => {
                const programme = catalogueMetadata(course.i18n);
                const quote = catalogueFeeSummary(programme, course.c_amount, t);
                const level = programme?.text("level") || COURSE_LEVELS[course.c_level] || `${t("level")} ${course.c_level}`;
                const duration = programme?.text("duration") || (course.c_duration > 0 ? `${course.c_duration} ${t("monthsWord")}` : "");
                const campus = programme?.text("variant") || programme?.text("campus");
                const award = course.c_award && course.c_award !== level ? course.c_award : "";
                const facts = [level, duration && duration !== t("courseUnconfirmed") ? duration : "", campus, award].filter(Boolean);
                return (
                  <li key={course.c_id}>
                    <Link href={`/course-details/${course.c_url_code || course.c_id}`} className="university-course-link" prefetch={false}>
                      <h3>{course.c_name}</h3>
                      <p className="university-course-fee-amount">
                        {quote.value !== "—" ? <strong>{quote.value}</strong> : <span className="university-course-fee-empty">—</span>}
                      </p>
                      <p className="university-course-facts">{facts.length > 0 ? facts.join(" · ") : "\u00A0"}</p>
                      <p className="university-course-fee-label">{quote.value !== "—" ? t("courseFee") : "\u00A0"}</p>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : <p className="university-detail-note">{t("noCoursesAvailable")}</p>}
        </section>

        <section id="institution-awards" className="university-detail-directory" aria-labelledby="university-awards-heading">
          <h2 id="university-awards-heading">{t("scholarships")}</h2>
          {scholarships.length > 0 ? (
            <ul className="university-course-list" role="list">
              {scholarships.map((award) => {
                const levels = String(award.s_level_id || "").split(",")
                  .map((id) => COURSE_LEVELS[Number(id.trim())]).filter(Boolean);
                return (
                  <li key={award.s_id}>
                    <Link href={`/scholarship/${award.s_url_code || award.s_id}`} className="university-course-link" prefetch={false}>
                      <div>
                        <h3>{award.s_title}</h3>
                        {levels.length > 0 && <p>{levels.join(" · ")}</p>}
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : <p className="university-detail-note">{t("noScholarshipsAvailable")}</p>}
        </section>
      </div>
    </main>
  );
}
