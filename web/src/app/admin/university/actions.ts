"use server";
import { CMS_I18N_FIELDS } from "@/lib/admin/cmsFields";
import { combineHours } from "@/lib/admin/constants";
import { mergeCmsI18n, parseI18nForm } from "@/lib/i18n/cms";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin/auth";
import { createServiceClient } from "@/lib/supabase/server";
import { nextSerialId } from "@/lib/nextSerialId";
import { resolveImageUpdate, resolveMultiImageUpdate, deleteById } from "@/lib/admin/actions";
import { STATUS } from "@/lib/admin/status";

async function setUniversityStatus(id: number, status: number) {
  await requireAdmin();
  const supabase = createServiceClient();
  const { error } = await supabase
    .from("universities")
    .update({ u_status: status, updated_at: new Date().toISOString() })
    .eq("u_id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/admin/university");
}

export async function activateUniversity(id: number) {
  await setUniversityStatus(id, STATUS.ACTIVE);
}
export async function deactivateUniversity(id: number) {
  await setUniversityStatus(id, STATUS.INACTIVE);
}
export async function archiveUniversity(id: number) {
  await setUniversityStatus(id, STATUS.ARCHIVED);
}
export async function restoreUniversity(id: number) {
  await setUniversityStatus(id, STATUS.ACTIVE);
}
export async function hideUniversity(id: number) {
  await deactivateUniversity(id);
}
export async function deleteUniversity(id: number) {
  await deleteById("universities", "u_id", id, "/admin/university");
}

type IntakePayload = {
  ui_id?: number | null;
  title?: string;
  year?: number;
  text?: string;
  ui_status?: number;
};

function parseIntakePayload(formData: FormData): IntakePayload[] | null {
  const raw = formData.get("university_intakes");
  if (raw === null) return null;
  if (typeof raw !== "string") throw new Error("Invalid intake calendars payload.");
  if (!raw.trim()) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Invalid intake calendars data.");
  }
  if (!Array.isArray(parsed)) throw new Error("Invalid intake calendars data.");
  return parsed.map((item) => {
    const row = (item && typeof item === "object" ? item : {}) as IntakePayload;
    return {
      ui_id: row.ui_id ? Number(row.ui_id) : null,
      title: String(row.title || "").trim(),
      year: Number(row.year) || new Date().getFullYear(),
      text: String(row.text || "").trim(),
      ui_status: Number(row.ui_status) === 0 ? 0 : 1,
    };
  });
}

async function syncUniversityIntakes(
  supabase: ReturnType<typeof createServiceClient>,
  universityId: number,
  rows: IntakePayload[],
) {
  const { data: existing, error: loadError } = await supabase
    .from("university_intakes")
    .select("ui_id")
    .eq("ui_uni_id", universityId);
  if (loadError) throw new Error(loadError.message);

  const kept = new Set<number>();
  const now = new Date().toISOString();
  for (const row of rows) {
    if (!row.title && !row.text) continue;
    const payload = {
      ui_uni_id: universityId,
      ui_level_id: 0,
      ui_month: JSON.stringify({
        title: row.title || `${row.year} intakes`,
        year: row.year || new Date().getFullYear(),
        text: row.text || "",
      }),
      ui_status: row.ui_status === 0 ? 0 : 1,
      updated_at: now,
    };
    if (row.ui_id) {
      const { error } = await supabase.from("university_intakes").update(payload).eq("ui_id", row.ui_id);
      if (error) throw new Error(error.message);
      kept.add(row.ui_id);
    } else {
      const uiId = await nextSerialId(supabase, "university_intakes", "ui_id");
      const { error } = await supabase.from("university_intakes").insert({
        ...payload,
        ui_id: uiId,
        created_at: now,
      });
      if (error) throw new Error(error.message);
      kept.add(uiId);
    }
  }

  for (const row of existing || []) {
    if (kept.has(row.ui_id)) continue;
    const { error } = await supabase
      .from("university_intakes")
      .update({ ui_status: 0, updated_at: now })
      .eq("ui_id", row.ui_id);
    if (error) throw new Error(error.message);
  }
}

export async function saveUniversity(formData: FormData) {
  await requireAdmin();
  const supabase = createServiceClient();
  const idRaw = String(formData.get("u_id") || "");
  const logo = await resolveImageUpdate(formData, "logo", "university/logo");
  const images = await resolveMultiImageUpdate(formData, "img", "university/images");
  const hours1 = String(formData.get("hours1") || "");
  const hours2 = String(formData.get("hours2") || "");
  const title = String(formData.get("u_name") || "");
  const intakes = parseIntakePayload(formData);
  let previousHours = "";
  let previousUrl = "";
  let universityId = idRaw ? Number(idRaw) : 0;
  let previousI18n: unknown = null;

  if (idRaw) {
    const { data: previous, error: readError } = await supabase
      .from("universities")
      .select("i18n,u_hours,u_url_code")
      .eq("u_id", universityId)
      .single();
    if (readError) throw new Error(readError.message);
    previousHours = String(previous.u_hours || "");
    previousUrl = previous.u_url_code || "";
    previousI18n = previous.i18n;
  }

  const intOrZero = (value: FormDataEntryValue | null) => {
    const raw = String(value ?? "").trim();
    if (!raw) return 0;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? Math.trunc(parsed) : 0;
  };

  const row: Record<string, unknown> = {
    u_name: title,
    u_has_rank: intOrZero(formData.get("u_has_rank")),
    u_ranking: String(formData.get("u_ranking") || ""),
    u_student: intOrZero(formData.get("u_student")),
    u_staff: intOrZero(formData.get("u_staff")),
    u_year: String(formData.get("u_year") || ""),
    u_desc: String(formData.get("u_desc") || ""),
    u_addr: String(formData.get("u_addr") || ""),
    u_branch: String(formData.get("u_branch") || ""),
    u_state: intOrZero(formData.get("u_state")),
    u_country: intOrZero(formData.get("u_country")),
    u_hours: combineHours(hours1, hours2, previousHours),
    u_has_branch: intOrZero(formData.get("u_has_branch")),
    u_type: intOrZero(formData.get("u_type")),
    u_status: intOrZero(formData.get("u_status")) || STATUS.ACTIVE,
    updated_at: new Date().toISOString(),
  };
  if (logo !== undefined) row.u_logo = logo;
  if (images !== undefined) row.u_img = images;
  const translations = parseI18nForm(formData, CMS_I18N_FIELDS.university);

  if (idRaw) {
    row.i18n = mergeCmsI18n(previousI18n, translations);
    const { error } = await supabase.from("universities").update(row).eq("u_id", universityId);
    if (error) throw new Error(error.message);
  } else {
    universityId = await nextSerialId(supabase, "universities", "u_id");
    const url = title.replace(/[^a-zA-Z0-9_ -]/g, "").replace(/ /g, "_") + "_" + Date.now();
    row.i18n = translations;
    const { error } = await supabase.from("universities").insert({
      ...row,
      u_id: universityId,
      u_url_code: url,
      created_at: new Date().toISOString(),
    });
    if (error) throw new Error(error.message);
    previousUrl = url;
  }

  if (intakes) {
    await syncUniversityIntakes(supabase, universityId, intakes);
  }

  revalidatePath("/admin/university");
  revalidatePath(`/admin/university/${universityId}`);
  if (previousUrl) revalidatePath(`/university/${previousUrl}`);
  revalidatePath(`/university/${universityId}`);
  redirect("/admin/university");
}
