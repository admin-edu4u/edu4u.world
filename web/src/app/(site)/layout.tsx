import { FooterWrapper } from "@/components/FooterWrapper";
import { HeaderWrapper } from "@/components/HeaderWrapper";
import { LegacySiteScripts } from "@/components/LegacySiteScripts";
import { LocaleProvider } from "@/components/LocaleProvider";
import { MemberAuthProvider } from "@/components/MemberAuthProvider";
import { SiteModals } from "@/components/SiteModals";
import { HomePopups } from "@/components/HomePopups";
import { createPublicClient } from "@/lib/supabase/server";
import { STATUS } from "@/lib/admin/status";
import { mediaUrl } from "@/lib/admin/media";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { getLocale } from "@/lib/i18n/locale";
import { getMemberSession } from "@/lib/member/session";
import { getSiteSettings } from "@/lib/siteSettings";
import "./edu-form.css";

export const dynamic = "force-dynamic";

export default async function SiteLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const locale = await getLocale();
  const supabase = createPublicClient();
  const [dictionary, settings, memberSession, { data: popups }] = await Promise.all([
    getDictionary(locale),
    getSiteSettings(),
    getMemberSession(),
    supabase.from("pop_up").select("pu_id,pu_img,pu_url,pu_sort")
      .eq("pu_status", STATUS.ACTIVE)
      .order("pu_sort", { ascending: true })
      .order("pu_id", { ascending: true }),
  ]);

  const popupItems = (popups || []).filter((popup) => popup.pu_img && popup.pu_url).map((popup) => ({
    id: Number(popup.pu_id),
    img: mediaUrl("home", popup.pu_img),
    url: String(popup.pu_url),
  }));

  const initialMember = memberSession
    ? { userId: memberSession.userId, email: memberSession.email }
    : null;

  return (
    <LocaleProvider
      locale={locale}
      dictionary={dictionary}
      flags={{ careersHidden: settings.careersHidden }}
    >
      <MemberAuthProvider initialMember={initialMember}>
        <div className="edu-site d-flex flex-column">
          <HeaderWrapper />
          {children}
          <FooterWrapper />
          <SiteModals />
          <HomePopups items={popupItems} />
          <LegacySiteScripts />
        </div>
      </MemberAuthProvider>
    </LocaleProvider>
  );
}
