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

function discountHasAward(row: { sd_amt?: number | null; sd_percentage?: number | null; sd_status?: number | null }) {
  if (Number(row.sd_status) === 0) return false;
  return Number(row.sd_amt) > 0 || Number(row.sd_percentage) > 0;
}

async function scholarshipHasPublishedAward(
  supabase: ReturnType<typeof createServiceClient>,
  scholarshipId: number,
) {
  const { data, error } = await supabase
    .from("scholarship_discount")
    .select("sd_amt,sd_percentage,sd_status")
    .eq("sd_s_id", scholarshipId)
    .neq("sd_status", 0);
  if (error) throw new Error(error.message);
  return (data || []).some((row) => discountHasAward(row));
}

async function setScholarshipStatus(id: number, status: number) {
  await requireAdmin();
  const supabase = createServiceClient();
  let nextStatus = status;
  if (status === STATUS.ACTIVE) {
    const hasAward = await scholarshipHasPublishedAward(supabase, id);
    if (!hasAward) nextStatus = STATUS.DRAFT;
  }
  const { error } = await supabase
    .from("scholarships")
    .update({ s_status: nextStatus, updated_at: new Date().toISOString() })
    .eq("s_id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/admin/scholarship");
}

export async function activateScholarship(id: number) {
  await setScholarshipStatus(id, STATUS.ACTIVE);
}

export async function deactivateScholarship(id: number) {
  await setScholarshipStatus(id, STATUS.INACTIVE);
}

export async function archiveScholarship(id: number) {
  await setScholarshipStatus(id, STATUS.ARCHIVED);
}

export async function restoreScholarship(id: number) {
  await setScholarshipStatus(id, STATUS.ACTIVE);
}

export async function deleteScholarship(id: number) {
  await deleteById("scholarships", "s_id", id, "/admin/scholarship");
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

async function syncScholarshipDiscounts(
  supabase: ReturnType<typeof createServiceClient>,
  scholarshipId: number,
  rows: DiscountPayload[],
) {
  const { data: existing, error: loadError } = await supabase
    .from("scholarship_discount")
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
      const { error } = await supabase.from("scholarship_discount").update(payload).eq("sd_id", row.sd_id);
      if (error) throw new Error(error.message);
      kept.add(row.sd_id);
    } else {
      const sdId = await nextSerialId(supabase, "scholarship_discount", "sd_id");
      const { error } = await supabase.from("scholarship_discount").insert({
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
      .from("scholarship_discount")
      .update({ sd_status: 0, updated_at: now })
      .eq("sd_id", row.sd_id);
    if (error) throw new Error(error.message);
  }
}

export async function saveScholarship(formData: FormData) {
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
    s_uni_id: Number(formData.get("s_uni_id") || 0),
    s_level_id: joinCsvIds(formData, "s_level_id", "s_level_id_text"),
    s_has_interview: Number(formData.get("s_has_interview") || 0),
    s_study_field: joinCsvIds(formData, "s_study_field", "s_study_field_text"),
    s_criteria: String(formData.get("s_criteria") || ""),
    s_highlights: String(formData.get("s_highlights") || ""),
    s_award: String(formData.get("s_award") || ""),
    s_details: String(formData.get("s_details") || ""),
    s_application: String(formData.get("s_application") || ""),
    s_type: joinCsvIds(formData, "s_type", "s_type_text"),
    s_coverage: joinCsvIds(formData, "s_coverage", "s_coverage_text"),
    s_requirement: joinCsvIds(formData, "s_requirement", "s_requirement_text"),
    s_status: Number(formData.get("s_status") || STATUS.ACTIVE),
    updated_at: new Date().toISOString(),
  };
  if (logo !== undefined) row.s_c_logo = logo;
  const translations = parseI18nForm(formData, CMS_I18N_FIELDS.scholarship);
  let previousUrl = "";
  let scholarshipId = idRaw ? Number(idRaw) : 0;

  if (idRaw) {
    const { data: previous, error: readError } = await supabase
      .from("scholarships")
      .select("i18n,s_url_code")
      .eq("s_id", scholarshipId)
      .single();
    if (readError) throw new Error(readError.message);
    previousUrl = previous.s_url_code || "";
    row.i18n = mergeCmsI18n(previous.i18n, translations);
    const { error } = await supabase.from("scholarships").update(row).eq("s_id", scholarshipId);
    if (error) throw new Error(error.message);
  } else {
    scholarshipId = await nextSerialId(supabase, "scholarships", "s_id");
    const url = title.replace(/[^a-zA-Z0-9_ -]/g, "").replace(/ /g, "_") + "_" + Date.now();
    row.i18n = translations;
    const { error } = await supabase.from("scholarships").insert({
      ...row,
      s_id: scholarshipId,
      s_url_code: url,
      created_at: new Date().toISOString(),
    });
    if (error) throw new Error(error.message);
    previousUrl = url;
  }

  if (discounts) {
    await syncScholarshipDiscounts(supabase, scholarshipId, discounts);
  }

  // No published award amount/percent stays draft (never active at RM0).
  const hasAward = discounts
    ? discounts.some((row) => discountHasAward(row))
    : await scholarshipHasPublishedAward(supabase, scholarshipId);
  if (!hasAward && Number(row.s_status) === STATUS.ACTIVE) {
    const { error: draftError } = await supabase
      .from("scholarships")
      .update({ s_status: STATUS.DRAFT, updated_at: new Date().toISOString() })
      .eq("s_id", scholarshipId);
    if (draftError) throw new Error(draftError.message);
  }

  revalidatePath("/admin/scholarship");
  revalidatePath(`/admin/scholarship/${scholarshipId}`);
  if (previousUrl) revalidatePath(`/scholarship/${previousUrl}`);
  revalidatePath(`/scholarship/${scholarshipId}`);
  redirect("/admin/scholarship");
}
