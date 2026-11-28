import { requireAdmin } from "@/lib/admin/auth";
import { createServiceClient } from "@/lib/supabase/server";
import { ScholarshipDiscountEditor } from "@/components/admin/ScholarshipDiscountEditor";
import {
  COURSE_LEVELS,
  SCHOLARSHIP_COVERAGE,
  SCHOLARSHIP_REQUIREMENTS,
  SCHOLARSHIP_TYPES,
  optionsFromRecord,
} from "@/lib/admin/constants";
import {
  AdminField,
  AdminForm,
  AdminFormActions,
  AdminFormSection,
  AdminImageField,
  AdminLocalizedField,
  AdminPageHeader,
  AdminSelect,
  AdminStatusSelect,
  AdminYesNoSelect,
} from "@/components/admin/AdminUi";
import { SubmitButton } from "@/components/admin/DeleteButton";
import { saveScholarship } from "../actions";

export default async function Page() {
  await requireAdmin();
  const supabase = createServiceClient();
  const [{ data: unis }, { data: subCats }, { data: gradeRows }] = await Promise.all([
    supabase.from("universities").select("u_id,u_name").eq("u_status", 1).order("u_name"),
    supabase.from("sub_cats").select("sc_id,sc_name").order("sc_name"),
    supabase
      .from("subject_grades")
      .select("sg_id,sg_s_id,sg_grade")
      .eq("sg_status", 1)
      .not("sg_grade", "is", null)
      .order("sg_s_id")
      .order("sg_id"),
  ]);
  const grades = (gradeRows || [])
    .filter((grade) => grade.sg_grade)
    .map((grade) => ({
      id: String(grade.sg_id),
      label: String(grade.sg_grade),
      levelId: Number(grade.sg_s_id) || 0,
    }));
  return (
    <>
      <AdminPageHeader title="Add scholarship" />
      <AdminForm action={saveScholarship} encType="multipart/form-data">
        <AdminFormSection title="Basics" description="Core details for this record.">
          <AdminLocalizedField name="s_title" label="Title" span={8} required />
          <AdminField label="University" span={4}>
            <AdminSelect
              name="s_uni_id"
              defaultValue=""
              placeholder="Search university..."
              options={[
                { value: "0", label: "None / corporate" },
                ...(unis || []).map((u) => ({ value: String(u.u_id), label: u.u_name })),
              ]}
            />
          </AdminField>
          <AdminStatusSelect name="s_status" />
          <AdminYesNoSelect name="s_is_corporate" label="Corporate" value={0} />
          <AdminLocalizedField name="s_c_name" label="Company name" span={6} />
          <AdminYesNoSelect name="s_has_interview" label="Interview" value={0} />
          <AdminImageField name="logo" label="Logo" folder="scholarships" />
        </AdminFormSection>

        <AdminFormSection title="Classification" description="Levels, fields, and scholarship attributes.">
          <AdminField label="Levels" span={6}>
            <AdminSelect
              name="s_level_id"
              multiple
              placeholder="Search levels..."
              options={optionsFromRecord(COURSE_LEVELS)}
            />
          </AdminField>
          <AdminField label="Study fields" span={6}>
            <AdminSelect
              name="s_study_field"
              multiple
              placeholder="Search study fields..."
              options={(subCats || []).map((c) => ({ value: String(c.sc_id), label: c.sc_name }))}
            />
          </AdminField>
          <AdminField label="Type" span={6}>
            <AdminSelect
              name="s_type"
              multiple
              placeholder="Search types..."
              options={optionsFromRecord(SCHOLARSHIP_TYPES)}
            />
          </AdminField>
          <AdminField label="Coverage" span={6}>
            <AdminSelect
              name="s_coverage"
              multiple
              placeholder="Search coverage..."
              options={optionsFromRecord(SCHOLARSHIP_COVERAGE)}
            />
          </AdminField>
          <AdminField label="Requirement" span={6}>
            <AdminSelect
              name="s_requirement"
              multiple
              placeholder="Search requirements..."
              options={optionsFromRecord(SCHOLARSHIP_REQUIREMENTS)}
            />
          </AdminField>
        </AdminFormSection>

        <AdminFormSection
          title="Award tiers"
          description="Grade tables and max award caps shown on the public scholarship page."
        >
          <AdminField span={12}>
            <ScholarshipDiscountEditor grades={grades} />
          </AdminField>
        </AdminFormSection>

        <AdminFormSection title="Content" description="Long-form text for the public page.">
          <AdminLocalizedField name="s_criteria" label="Criteria" span={12} kind="textarea" rows={3} />
          <AdminLocalizedField name="s_highlights" label="Highlights" span={12} kind="textarea" rows={3} />
          <AdminLocalizedField name="s_award" label="Award" span={12} kind="textarea" rows={3} />
          <AdminLocalizedField name="s_details" label="Details / requirements" span={12} kind="textarea" rows={3} />
          <AdminLocalizedField name="s_application" label="Application" span={12} kind="textarea" rows={3} />
        </AdminFormSection>
        <AdminFormActions backHref="/admin/scholarship">
          <SubmitButton />
        </AdminFormActions>
      </AdminForm>
    </>
  );
}
