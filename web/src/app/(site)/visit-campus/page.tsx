import { createPublicClient } from "@/lib/supabase/server";
import VisitCampusForm from "./VisitCampusForm";
import { getLocale } from "@/lib/i18n/locale";
import { getLocalized } from "@/lib/i18n/cms";

export default async function VisitCampusPage() {
  const supabase = createPublicClient();
  const locale = await getLocale();

  const { data: universities } = await supabase
    .from("universities")
    .select("u_id,u_name,i18n")
    .eq("u_status", 1)
    .order("u_name");

  const localizedUnis = (universities || []).map((u) => ({
    u_id: u.u_id,
    u_name: getLocalized(u, "u_name", locale),
  }));

  return (
    <div className="edu-visit-page edu-form-page mw-1200 mx-auto pt-140 pb-20 px-5 px-lg-0">
      <VisitCampusForm universities={localizedUnis} />
    </div>
  );
}
