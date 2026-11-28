import "server-only";
import { requireAdmin } from "@/lib/admin/auth";
import { catalogueMetadata } from "@/lib/programmeCatalogue";
import "./CatalogueRecordSources.css";

type SourceRow = {
  _row: number;
  _links: Record<string, string>;
  _awardKey?: string;
  [field: string]: unknown;
};
type SourceSections = Record<string, SourceRow[]>;
type RecordKind = "university" | "course" | "scholarship";

async function readSources(version: string, institution: string): Promise<SourceSections | null> {
  const origin = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!origin || !key || !/^[0-9a-f]{64}$/.test(version) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(institution)) return null;
  const response = await fetch(
    `${origin.replace(/\/$/, "")}/storage/v1/object/authenticated/catalogue-record-sources/${version}/${institution}.json.gz`,
    { headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: "no-store" },
  );
  if (!response.ok || !response.body) return null;
  return new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).json();
}

function getSections(records: SourceSections, kind: RecordKind, id: string): SourceSections {
  if (kind === "university") return {
    "Institution details": records.Institution,
    "Fee schedules": records.Fees,
    "Intake calendars": records.Intakes,
    "Award and offer sources": records.Awards,
    "Supporting documents": records.Documents,
  };
  if (kind === "scholarship") return {
    "Award terms and source": (records.Awards || []).filter((row) => row._awardKey === id),
  };
  const byId = (section: string) => (records[section] || []).filter((row) => row["Course ID"] === id);
  return {
    "Programme fields": byId("Programmes"),
    "Curriculum sections": byId("Curriculum"),
    "Fee comparisons": byId("Source comparison"),
  };
}

function sourceLabel(row: SourceRow) {
  const title = ["Programme as listed", "Calendar / intake document", "Award / offer document", "Document",
    "Year / semester / section", "Name", "Institution / folder"].find((field) => typeof row[field] === "string");
  return title ? String(row[title]) : `Source row ${row._row}`;
}

export async function CatalogueRecordSources({ i18n, kind }: { i18n: unknown; kind: RecordKind }) {
  const catalogue = catalogueMetadata(i18n);
  if (!catalogue) return null;
  await requireAdmin();
  const data = await readSources(catalogue.text("sourceVersion"), catalogue.text("institutionKey")).catch(() => null);
  if (!data) return null;
  const sections = Object.entries(getSections(data, kind, catalogue.key)).filter(([, rows]) => rows?.length);
  if (!sections.length) return null;

  return (
    <details className="catalogue-record-sources">
      <summary>Imported source data</summary>
      {sections.map(([label, rows]) => (
        <section key={label}>
          <h2>{label}</h2>
          {rows.map((row) => <details key={row._row}>
            <summary>{sourceLabel(row)}</summary>
            <dl>
              {Object.entries(row).filter(([field]) => !field.startsWith("_")).map(([field, value]) => {
                const link = row._links[field];
                return <div key={field}>
                  <dt>{field}</dt>
                  <dd>{link && /^https?:\/\//i.test(link)
                    ? <a href={link} target="_blank" rel="noopener noreferrer">{String(value ?? link)}</a>
                    : String(value ?? "—")}</dd>
                </div>;
              })}
            </dl>
          </details>)}
        </section>
      ))}
    </details>
  );
}
