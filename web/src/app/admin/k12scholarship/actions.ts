"use server";
import { CMS_I18N_FIELDS } from "@/lib/admin/cmsFields";
import { mergeCmsI18n, parseI18nForm } from "@/lib/i18n/cms";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin/auth";
import { createServiceClient } from "@/lib/supabase/server";
import { nextSerialId } from "@/lib/nextSerialId";
import { resolveImageUpdate, deleteById } from "@/lib/admin/actions";
import { joinCsvIds } from "@/lib/admin/constants";
import { STATUS } from "@/lib/admin/status";

async function setK12ScholarshipStatus(id: number, status: number) {
  await requireAdmin();
  const supabase = createServiceClient();
  const { error } = await supabase
    .from("int_scholarship")
    .update({ s_status: status, updated_at: new Date().toISOString() })
    .eq("s_id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/admin/k12scholarship");
}

export async function activateK12Scholarship(id: number) {
  await setK12ScholarshipStatus(id, STATUS.ACTIVE);
}

export async function deactivateK12Scholarship(id: number) {
  await setK12ScholarshipStatus(id, STATUS.INACTIVE);
}

export async function archiveK12Scholarship(id: number) {
  await setK12ScholarshipStatus(id, STATUS.ARCHIVED);
}

export async function restoreK12Scholarship(id: number) {
  await setK12ScholarshipStatus(id, STATUS.ACTIVE);
}

export async function deleteK12Scholarship(id: number) {
  await deleteById("int_scholarship", "s_id", id, "/admin/k12scholarship");
}

type DiscountPayload = {
  sd_id?: number | null;
  sd_level_id?: number;
  sd_count?: number;
  sd_grade?: string;
  sd_is_above?: number;
  sd_amt?: number;
  sd_percentage?: number;
  sd_desc?: string | null;
  sd_status?: number;
};

function parseDiscountPayload(formData: FormData): DiscountPayload[] | null {
  const raw = formData.get("scholarship_discounts");
  if (raw === null) return null;
  if (typeof raw !== "string") throw new Error("Invalid award tiers payload.");
  if (!raw.trim()) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Invalid award tiers data.");
  }
  if (!Array.isArray(parsed)) throw new Error("Invalid award tiers data.");
  return parsed.map((item) => {
    const row = (item && typeof item === "object" ? item : {}) as DiscountPayload;
    return {
      sd_id: row.sd_id ? Number(row.sd_id) : null,
      sd_level_id: Number(row.sd_level_id) || 0,
      sd_count: Number(row.sd_count) || 0,
      sd_grade: String(row.sd_grade ?? "0"),
      sd_is_above: Number(row.sd_is_above) || 0,
      sd_amt: Number(row.sd_amt) || 0,
      sd_percentage: Number(row.sd_percentage) || 0,
      sd_desc: row.sd_desc == null || row.sd_desc === "" ? null : String(row.sd_desc),
      sd_status: Number(row.sd_status) === 0 ? 0 : 1,
    };
  });
}

async function syncIntScholarshipDiscounts(
  supabase: ReturnType<typeof createServiceClient>,
  scholarshipId: number,
  rows: DiscountPayload[],
) {
  const { data: existing, error: loadError } = await supabase
    .from("int_scholarship_discount")
    .select("sd_id")
    .eq("sd_s_id", scholarshipId);
  if (loadError) throw new Error(loadError.message);

  const kept = new Set<number>();
  const now = new Date().toISOString();
  for (const row of rows) {
    const payload = {
      sd_s_id: scholarshipId,
      sd_level_id: row.sd_level_id || 0,
      sd_count: row.sd_count || 0,
      sd_grade: row.sd_grade || "0",
      sd_is_above: row.sd_is_above || 0,
      sd_amt: row.sd_amt || 0,
      sd_percentage: row.sd_percentage || 0,
      sd_is_amt: (row.sd_amt || 0) > 0 ? 1 : 0,
      sd_is_manual: 0,
      sd_desc: row.sd_desc,
      sd_status: row.sd_status === 0 ? 0 : 1,
      updated_at: now,
    };
    if (row.sd_id) {
      const { error } = await supabase.from("int_scholarship_discount").update(payload).eq("sd_id", row.sd_id);
      if (error) throw new Error(error.message);
      kept.add(row.sd_id);
    } else {
      const sdId = await nextSerialId(supabase, "int_scholarship_discount", "sd_id");
      const { error } = await supabase.from("int_scholarship_discount").insert({
        ...payload,
        sd_id: sdId,
        created_at: now,
      });
      if (error) throw new Error(error.message);
      kept.add(sdId);
    }
  }

  for (const row of existing || []) {
    if (kept.has(row.sd_id)) continue;
    const { error } = await supabase
      .from("int_scholarship_discount")
      .update({ sd_status: 0, updated_at: now })
      .eq("sd_id", row.sd_id);
    if (error) throw new Error(error.message);
  }
}

export async function saveK12Scholarship(formData: FormData) {
  await requireAdmin();
  const supabase = createServiceClient();
  const idRaw = String(formData.get("s_id") || "");
  const logo = await resolveImageUpdate(formData, "logo", "scholarships");
  const title = String(formData.get("s_title") || "");
  const discounts = parseDiscountPayload(formData);
  const row: Record<string, unknown> = {
    s_title: title,
    s_is_corporate: Number(formData.get("s_is_corporate") || 0),
    s_c_name: String(formData.get("s_c_name") || ""),
    s_int_id: Number(formData.get("s_int_id") || 0),
    s_has_interview: Number(formData.get("s_has_interview") || 0),
    s_criteria: String(formData.get("s_criteria") || ""),
    s_details: String(formData.get("s_details") || ""),
    s_application: String(formData.get("s_application") || ""),
    s_type: joinCsvIds(formData, "s_type"),
    s_coverage: joinCsvIds(formData, "s_coverage"),
    s_requirement: joinCsvIds(formData, "s_requirement"),
    s_status: Number(formData.get("s_status") || STATUS.ACTIVE),
    updated_at: new Date().toISOString(),
  };
  if (logo !== undefined) row.s_c_logo = logo;
  const translations = parseI18nForm(formData, CMS_I18N_FIELDS.k12Scholarship);
  let previousUrl = "";
  let scholarshipId = idRaw ? Number(idRaw) : 0;

  if (idRaw) {
    const { data: previous, error: readError } = await supabase
      .from("int_scholarship")
      .select("i18n,s_url_code")
      .eq("s_id", scholarshipId)
      .single();
    if (readError) throw new Error(readError.message);
    previousUrl = previous.s_url_code || "";
    row.i18n = mergeCmsI18n(previous.i18n, translations);
    const { error } = await supabase.from("int_scholarship").update(row).eq("s_id", scholarshipId);
    if (error) throw new Error(error.message);
  } else {
    scholarshipId = await nextSerialId(supabase, "int_scholarship", "s_id");
    const url = title.replace(/[^a-zA-Z0-9_ -]/g, "").replace(/ /g, "_") + "_" + Date.now();
    row.i18n = translations;
    const { error } = await supabase.from("int_scholarship").insert({
      ...row,
      s_id: scholarshipId,
      s_url_code: url,
      created_at: new Date().toISOString(),
    });
    if (error) throw new Error(error.message);
    previousUrl = url;
  }

  if (discounts) {
    await syncIntScholarshipDiscounts(supabase, scholarshipId, discounts);
  }

  revalidatePath("/admin/k12scholarship");
  revalidatePath(`/admin/k12scholarship/${scholarshipId}`);
  if (previousUrl) revalidatePath(`/k12-scholarship-details/${previousUrl}`);
  revalidatePath(`/k12-scholarship-details/${scholarshipId}`);
  redirect("/admin/k12scholarship");
}
