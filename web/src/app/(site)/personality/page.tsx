import { PathwayQuiz } from "@/components/PathwayQuiz";
import {
  DESCRIBE_OPTIONS,
  INTEREST_OPTIONS,
  type PersonalityOption,
} from "@/data/personalityOptions";
import { CMS_I18N_FIELDS } from "@/lib/admin/cmsFields";
import { createPublicClient } from "@/lib/supabase/server";
import { pickLocalizedFields } from "@/lib/i18n/cms";
import { getLocale } from "@/lib/i18n/locale";

function isActivePersonality(status: unknown) {
  return String(status) === "1";
}

async function loadPersonalityOptions(): Promise<{
  describeOptions: PersonalityOption[];
  interestOptions: PersonalityOption[];
}> {
  try {
    const supabase = createPublicClient();
    const locale = await getLocale();
    const { data } = await supabase
      .from("personalities")
      .select("p_id,p_name,p_type,p_status,i18n")
      .order("p_id");
    const active = (data || []).filter((row) => isActivePersonality(row.p_status));
    if (!active.length) {
      return { describeOptions: DESCRIBE_OPTIONS, interestOptions: INTEREST_OPTIONS };
    }
    const describeOptions = active
      .filter((row) => String(row.p_type) === "1")
      .map((row) => {
        const localized = pickLocalizedFields(row, CMS_I18N_FIELDS.personality, locale);
        return { id: Number(row.p_id), name: String(localized.p_name || row.p_name || "") };
      })
      .filter((row) => row.id && row.name);
    const interestOptions = active
      .filter((row) => String(row.p_type) === "2")
      .map((row) => {
        const localized = pickLocalizedFields(row, CMS_I18N_FIELDS.personality, locale);
        return { id: Number(row.p_id), name: String(localized.p_name || row.p_name || "") };
      })
      .filter((row) => row.id && row.name);
    return {
      describeOptions: describeOptions.length ? describeOptions : DESCRIBE_OPTIONS,
      interestOptions: interestOptions.length ? interestOptions : INTEREST_OPTIONS,
    };
  } catch {
    return { describeOptions: DESCRIBE_OPTIONS, interestOptions: INTEREST_OPTIONS };
  }
}

export default async function PersonalityPage() {
  const options = await loadPersonalityOptions();
  return (
    <main>
      <PathwayQuiz
        describeOptions={options.describeOptions}
        interestOptions={options.interestOptions}
      />
    </main>
  );
}
