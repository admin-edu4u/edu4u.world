import { createPublicClient } from "@/lib/supabase/server";
import { CDN } from "@/lib/cdn";
import RegisterInterestForm from "./RegisterInterestForm";

export default async function RegisterInterestPage() {
  const supabase = createPublicClient();

  const { data: banner } = await supabase
    .from("banners")
    .select("banner_id,banner_img")
    .eq("banner_status", 1)
    .limit(1)
    .single();

  const { data: states } = await supabase
    .from("states")
    .select("state_id,state_name")
    .eq("state_status", 1)
    .order("state_name");

  return (
    <div className="edu-form-page">
      {banner && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`${CDN}/images/banners/${banner.banner_img}`}
          className="banner-register"
          alt=""
        />
      )}
      <RegisterInterestForm states={states || []} />
    </div>
  );
}
