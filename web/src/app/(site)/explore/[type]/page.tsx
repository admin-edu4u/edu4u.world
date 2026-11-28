import { notFound } from "next/navigation";
import { createPublicClient } from "@/lib/supabase/server";
import ExploreClient, { type ExploreType } from "../ExploreClient";
import { getLocale } from "@/lib/i18n/locale";
import { pickLocalizedFields } from "@/lib/i18n/cms";
import { CMS_I18N_FIELDS } from "@/lib/admin/cmsFields";
import { getExploreFilterFacets } from "@/lib/exploreFilterFacets";

const TYPES: ExploreType[] = ["university", "course", "scholarship"];

export default async function ExploreSectionPage({
  params,
}: {
  params: Promise<{ type: string }>;
}) {
  const { type } = await params;
  if (!TYPES.includes(type as ExploreType)) notFound();
  const exploreType = type as ExploreType;

  const supabase = createPublicClient();
  const locale = await getLocale();

  const [{ data: studyFields }, { data: states }, { data: schFields }, facets] =
    await Promise.all([
      supabase.from("categories").select("c_id,c_name,i18n").eq("c_status", 1).order("c_name"),
      supabase.from("states").select("state_id,state_name").eq("state_status", 1).order("state_name"),
      // Scholarships store study fields as sub_cats IDs
      supabase.from("sub_cats").select("sc_id,sc_name,i18n").eq("sc_status", 1).order("sc_name"),
      getExploreFilterFacets(supabase, exploreType),
    ]);

  const localizedFields = (studyFields ?? []).map((r) =>
    pickLocalizedFields(r, CMS_I18N_FIELDS.category, locale),
  );
  const localizedSchFields = (schFields ?? []).map((r) =>
    pickLocalizedFields(r, CMS_I18N_FIELDS.subCat, locale),
  );

  const studyFieldIds = new Set(facets.studyFields);
  const stateIds = new Set(facets.states);
  const filteredStudyFields = exploreType === "scholarship"
    ? localizedSchFields
      .filter((r) => studyFieldIds.has(r.sc_id))
      .map((r) => ({ c_id: r.sc_id, c_name: r.sc_name }))
    : localizedFields.filter((r) => studyFieldIds.has(r.c_id));
  const filteredStates = (states ?? []).filter((s) => stateIds.has(s.state_id));

  return (
    <div className="explore-full pt-80">
      <ExploreClient
        type={exploreType}
        studyFields={filteredStudyFields}
        scholarshipFields={exploreType === "scholarship" ? filteredStudyFields : []}
        states={filteredStates}
        facets={facets}
      />
    </div>
  );
}
