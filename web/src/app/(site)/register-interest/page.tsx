import { createPublicClient } from "@/lib/supabase/server";
import { CDN } from "@/lib/cdn";
import RegisterInterestForm from "./RegisterInterestForm";

async function remoteImageExists(url: string) {
  try {
    const res = await fetch(url, { method: "HEAD", next: { revalidate: 3600 } });
    return res.ok;
  } catch {
    return false;
  }
}

export default async function RegisterInterestPage() {
  const supabase = createPublicClient();

  const { data: banner } = await supabase
    .from("banners")
    .select("banner_id,banner_img")
    .eq("banner_status", 1)
    .limit(1)
    .maybeSingle();

  const { data: states } = await supabase
    .from("states")
    .select("state_id,state_name")
    .eq("state_status", 1)
    .order("state_name");

  const bannerSrc = banner?.banner_img
    ? `${CDN}/images/banners/${banner.banner_img}`
    : null;
  const showBanner = bannerSrc ? await remoteImageExists(bannerSrc) : false;

  return (
    <div className="edu-form-page">
      {showBanner && bannerSrc ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={bannerSrc}
          className="banner-register"
          alt=""
        />
      ) : null}
      <RegisterInterestForm states={states || []} />
    </div>
  );
}
