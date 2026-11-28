import type { catalogueMetadata } from "@/lib/programmeCatalogue";
import "./CatalogueProgrammeFees.css";

export function CatalogueProgrammeNotes({
  catalogue,
  universityUrl,
  t,
}: {
  catalogue: NonNullable<ReturnType<typeof catalogueMetadata>>;
  universityUrl?: string;
  t: (key: string) => string;
}) {
  const official = catalogue.link("officialProgramme");
  const intakeSource = catalogue.link("intakeSource");
  const durationSource = catalogue.link("durationSource");
  const qualificationSource = catalogue.link("qualificationSource");
  const qualificationNote = catalogue.text("qualificationNote");
  const curriculumSource = catalogue.link("curriculumSource");
  const sourceLinks = [
    { href: curriculumSource !== official ? curriculumSource : "", label: t("publishedCurriculum") },
    { href: intakeSource, label: t("publishedIntakes") },
    { href: catalogue.text("intakes").startsWith("Programme dates not assigned.") && universityUrl ? universityUrl + "#intake-calendars" : "", label: t("universityIntakeCalendars") },
    { href: durationSource, label: t("publishedProgrammeDuration") },
    { href: qualificationSource, label: t("qualificationRegister") },
    { href: universityUrl ? `${universityUrl}/fees` : "", label: t("institutionFeeSchedules") },
  ].filter((source, index, links) => source.href && source.href !== official && links.findIndex((link) => link.href === source.href) === index);
  if (!sourceLinks.length && !qualificationNote && !catalogue.text("gaps")) return null;
  return (
    <section className="course-info-section">
      <h2>{t("courseReferences")}</h2>
      {qualificationNote && <p>{qualificationNote}</p>}
      {sourceLinks.length > 0 && <ul className="course-reference-list">
        {sourceLinks.map(({ href, label }) => <li key={href}><a href={href}>{label}</a></li>)}
      </ul>}
      {catalogue.text("gaps") && (
        <p>{catalogue.text("gaps").split("; ").join(". ")}.</p>
      )}
    </section>
  );
}
