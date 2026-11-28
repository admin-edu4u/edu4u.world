import Link from "next/link";
import { notFound } from "next/navigation";
import { ProgrammeFeeSchedule } from "@/components/CatalogueProgrammeFees";
import { catalogueMetadata, readProgrammeFeeOptions } from "@/lib/programmeCatalogue";
import { createPublicClient } from "@/lib/supabase/server";

type Props = {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ q?: string | string[] }>;
};

export default async function UniversityFeesPage({ params, searchParams }: Props) {
  const [{ code }, { q }] = await Promise.all([params, searchParams]);
  let query = createPublicClient().from("universities").select("u_name,catalogue:i18n->catalogue,fee_schedules:i18n->catalogue_fee_schedules").eq("u_status", 1);
  query = /^\d+$/.test(code) ? query.eq("u_id", Number(code)) : query.eq("u_url_code", code);
  const { data } = await query.maybeSingle();
  if (!data || !catalogueMetadata({ catalogue: data.catalogue })) notFound();
  const schedules = readProgrammeFeeOptions(data.fee_schedules);

  const input = typeof q === "string" ? q.trim().slice(0, 150) : "";
  const terms = input.toLowerCase().split(/\s+/).filter(Boolean);
  const rows = schedules.filter((row) => {
    const haystack = [row.name, row.campus, row.mode, row.year].join(" ").toLowerCase();
    return terms.every((term) => haystack.includes(term));
  }).toSorted((a, b) => (b.year || 0) - (a.year || 0) || a.name.localeCompare(b.name));

  return (
    <main className="mw-1200 mx-auto pt-80 pb-20 px-5 px-lg-0">
      <p><Link href={`/university/${encodeURIComponent(code)}`}>Back to {data.u_name}</Link></p>
      <h1 className="criteria mb-3">Published fee schedules</h1>
      <p className="mb-5">Check the programme, campus, study mode and source year before using a fee.</p>
      <form className="mb-6 d-flex flex-wrap align-items-end gap-3">
        <div>
          <label className="form-label" htmlFor="fee-search">Find a programme, campus or year</label>
          <input className="form-control" id="fee-search" name="q" type="search" defaultValue={input} />
        </div>
        <button className="btn btn-dark" type="submit">Search fees</button>
      </form>
      <p>{rows.length} {rows.length === 1 ? "fee schedule" : "fee schedules"}</p>
      {rows.length === 0 && <p>{input ? "No schedules match this search." : "This institution has no published fee schedules."}</p>}
      {rows.map((row) => <ProgrammeFeeSchedule key={row.row} option={row} />)}
    </main>
  );
}
