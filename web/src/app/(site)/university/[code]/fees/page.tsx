import Link from "next/link";
import { notFound } from "next/navigation";
import { ProgrammeFeeSchedule } from "@/components/CatalogueProgrammeFees";
import { catalogueMetadata, readProgrammeFeeOptions } from "@/lib/programmeCatalogue";
import { createPublicClient } from "@/lib/supabase/server";
import { getLocale } from "@/lib/i18n/locale";
import { getDictionary, translate } from "@/lib/i18n/dictionaries";

type Props = {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ q?: string | string[] }>;
};

export default async function UniversityFeesPage({ params, searchParams }: Props) {
  const [{ code }, { q }, locale] = await Promise.all([params, searchParams, getLocale()]);
  const dict = await getDictionary(locale);
  const t = (key: string) => translate(dict, key);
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
      <p><Link href={`/university/${encodeURIComponent(code)}`}>{t("backToNamedUniversity").replace("{name}", data.u_name)}</Link></p>
      <h1 className="criteria mb-3">{t("universityFeeSchedules")}</h1>
      <p className="mb-5">{t("feeSchedulesIntro")}</p>
      <form className="mb-6 d-flex flex-wrap align-items-end gap-3">
        <div>
          <label className="form-label" htmlFor="fee-search">{t("findProgrammeCampusYear")}</label>
          <input className="form-control" id="fee-search" name="q" type="search" defaultValue={input} />
        </div>
        <button className="btn btn-dark" type="submit">{t("searchFees")}</button>
      </form>
      <p>{rows.length === 1 ? t("feeScheduleOne") : t("feeSchedulesMany").replace("{count}", String(rows.length))}</p>
      {rows.length === 0 && <p>{input ? t("noSchedulesMatch") : t("noPublishedFeeSchedules")}</p>}
      {rows.map((row) => <ProgrammeFeeSchedule key={row.row} option={row} t={t} />)}
    </main>
  );
}
