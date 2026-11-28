"use server";
import { parseCourseStructure } from "@/lib/courseStructure";
import { CMS_I18N_FIELDS } from "@/lib/admin/cmsFields";
import { parseI18nForm } from "@/lib/i18n/cms";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin/auth";
import { createServiceClient } from "@/lib/supabase/server";
import { nextSerialId } from "@/lib/nextSerialId";

import { joinCsvIds } from "@/lib/admin/constants";
import { deleteById } from "@/lib/admin/actions";
import { STATUS } from "@/lib/admin/status";
import { FIXED_COURSE_FEES, isFixedCourseFeeName } from "@/lib/courseFeeLabels";

async function setCourseStatus(id: number, status: number) {
  await requireAdmin();
  const supabase = createServiceClient();
  let nextStatus = status;
  if (status === STATUS.ACTIVE) {
    const { data, error: readError } = await supabase
      .from("courses")
      .select("c_amount")
      .eq("c_id", id)
      .maybeSingle();
    if (readError) throw new Error(readError.message);
    if (!(Number(data?.c_amount) > 0)) nextStatus = STATUS.DRAFT;
  }
  const { error } = await supabase.from("courses").update({ c_status: nextStatus, updated_at: new Date().toISOString() }).eq("c_id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/admin/course");
}

export async function activateCourse(id: number) { await setCourseStatus(id, STATUS.ACTIVE); }
export async function deactivateCourse(id: number) { await setCourseStatus(id, STATUS.INACTIVE); }
export async function archiveCourse(id: number) { await setCourseStatus(id, STATUS.ARCHIVED); }
export async function restoreCourse(id: number) { await setCourseStatus(id, STATUS.ACTIVE); }
export async function hideCourse(id: number) { await deactivateCourse(id); }
export async function deleteCourse(id: number) {
  await deleteById("courses", "c_id", id, "/admin/course");
}

export async function saveCourse(formData: FormData) {
  await requireAdmin();
  const supabase = createServiceClient();
  const idRaw = String(formData.get("c_id") || "");
  const name = String(formData.get("c_name") || "");
  const uni = Number(formData.get("c_uni") || 0);
  const row: Record<string, unknown> = {
    c_name: name,
    c_uni: uni,
    c_level: Number(formData.get("c_level") || 0),
    c_stream: Number(formData.get("c_stream") || 0),
    c_intake: joinCsvIds(formData, "c_intake"),
    c_duration: String(formData.get("c_duration") || ""),
    c_award: String(formData.get("c_award") || ""),
    c_has_internship: Number(formData.get("c_has_internship") || 0),
    c_internship_duration: String(formData.get("c_internship_duration") || ""),
    c_outline: String(formData.get("c_outline") || ""),
    c_is_malaysian: Number(formData.get("c_is_malaysian") || 2),
    c_amount: Number(formData.get("c_amount") || 0),
    c_amount_bumi: Number(formData.get("c_amount_bumi") || 0),
    c_amount_international: Number(formData.get("c_amount_international") || 0),
    c_main_cat: Number(formData.get("c_main_cat") || 0),
    c_sub_cat: Number(formData.get("c_sub_cat") || 0),
    c_english_required: String(formData.get("c_english_required") || ""),
    c_entry_req: String(formData.get("c_entry_req") || ""),
    c_core: String(formData.get("c_core") || ""),
    c_elective: String(formData.get("c_elective") || ""),
    c_other: String(formData.get("c_other") || ""),
    c_status: Number(formData.get("c_status") || STATUS.ACTIVE),
    updated_at: new Date().toISOString(),
  };
  // Published catalogue fees must be set; RM0 stays draft.
  if (!(Number(row.c_amount) > 0)) row.c_status = STATUS.DRAFT;
  const bumiRaw = formData.get("c_is_bumiputra");
  if (bumiRaw !== null) row.c_is_bumiputra = Number(bumiRaw || 0);
  // Preserve namespaced metadata and the structure when saving from an older form.
  let previousI18n: Record<string, unknown> = {};
  let previousUrl = "";
  if (idRaw) {
    const { data: existing, error } = await supabase.from("courses").select("i18n,c_url_code").eq("c_id", Number(idRaw)).single();
    if (error) throw new Error(error.message);
    if (existing.i18n && typeof existing.i18n === "object" && !Array.isArray(existing.i18n)) previousI18n = existing.i18n;
    previousUrl = existing.c_url_code || "";
  }
  const structureInput = formData.get("course_structure");
  let structureMetadata: Record<string, unknown> = {};
  if (structureInput !== null) {
    if (typeof structureInput !== "string" || structureInput.length > 500000) throw new Error("Course structure is too large.");
    let parsed: unknown;
    try { parsed = JSON.parse(structureInput); } catch { throw new Error("Invalid course structure data."); }
    structureMetadata = { course_structure: parseCourseStructure(parsed) };
  }
  row.i18n = { ...previousI18n, ch: {}, bm: {}, ...parseI18nForm(formData, CMS_I18N_FIELDS.course), ...structureMetadata };
  let courseId = idRaw ? Number(idRaw) : 0;
  if (idRaw) {
    const { error } = await supabase.from("courses").update(row).eq("c_id", courseId);
    if (error) throw new Error(error.message);
  } else {
    courseId = await nextSerialId(supabase, "courses", "c_id");
    const url = (name + "_" + uni).replace(/[^a-zA-Z0-9_ -]/g, "").replace(/ /g, "_") + "_" + Date.now();
    const { error } = await supabase.from("courses").insert({
      ...row, c_id: courseId, c_url_code: url, created_at: new Date().toISOString(),
    });
    if (error) throw new Error(error.message);
  }
  await saveFixedCourseFees(supabase, courseId, formData);
  revalidatePath("/admin/course");
  revalidatePath(`/admin/course/${courseId}`);
  if (previousUrl) revalidatePath(`/course-details/${previousUrl}`);
  revalidatePath(`/course-details/${courseId}`);
  redirect("/admin/course");
}

async function saveFixedCourseFees(
  supabase: ReturnType<typeof createServiceClient>,
  courseId: number,
  formData: FormData,
) {
  const { data: existing, error: loadError } = await supabase
    .from("course_fees")
    .select("cf_id,cf_name,cf_status")
    .eq("cf_c_id", courseId);
  if (loadError) throw new Error(loadError.message);

  const now = new Date().toISOString();
  for (const fee of FIXED_COURSE_FEES) {
    const enabled = Number(formData.get(`fixed_fee_${fee.key}_enabled`) || 0) === 1;
    const amount = Number(formData.get(`fixed_fee_${fee.key}_amount`) || 0);
    const show = enabled && amount > 0;
    const matches = (existing || []).filter(
      (row) => row.cf_name && isFixedCourseFeeName(String(row.cf_name), fee.name),
    );
    if (show) {
      const primary = matches[0];
      const payload = {
        cf_c_id: courseId,
        cf_type: 1,
        cf_name: fee.name,
        cf_amount: amount,
        cf_amount_bumi: amount,
        cf_amount_international: amount,
        cf_payment_frequency: 1,
        cf_status: 1,
        updated_at: now,
      };
      if (primary) {
        const { error } = await supabase.from("course_fees").update(payload).eq("cf_id", primary.cf_id);
        if (error) throw new Error(error.message);
      } else {
        const cfId = await nextSerialId(supabase, "course_fees", "cf_id");
        const { error } = await supabase.from("course_fees").insert({
          ...payload,
          cf_id: cfId,
          created_at: now,
        });
        if (error) throw new Error(error.message);
      }
      for (const duplicate of matches.slice(1)) {
        const { error } = await supabase
          .from("course_fees")
          .update({ cf_status: 0, updated_at: now })
          .eq("cf_id", duplicate.cf_id);
        if (error) throw new Error(error.message);
      }
    } else {
      for (const row of matches) {
        const { error } = await supabase
          .from("course_fees")
          .update({ cf_status: 0, updated_at: now })
          .eq("cf_id", row.cf_id);
        if (error) throw new Error(error.message);
      }
    }
  }
}
