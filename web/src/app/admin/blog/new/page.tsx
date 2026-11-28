import { BlogBodyEditor } from "@/components/admin/BlogBodyEditor";
import { requireAdmin } from "@/lib/admin/auth";
import {
  AdminField,
  AdminForm,
  AdminFormActions,
  AdminFormSection,
  AdminImageField,
  AdminPageHeader,
  AdminStatusSelect,
} from "@/components/admin/AdminUi";
import { SubmitButton } from "@/components/admin/DeleteButton";
import { STATUS } from "@/lib/admin/status";
import { saveBlog } from "../actions";

export default async function NewBlogPage() {
  await requireAdmin();

  return (
    <>
      <AdminPageHeader title="Add blog" />
      <AdminForm action={saveBlog} encType="multipart/form-data">
        <AdminFormSection title="Basics" description="Title, URL, and status.">
          <AdminField label="Title" span={8}><input name="b_title" className="form-control" required /></AdminField>
          <AdminField label="URL code" span={8}>
            <input name="b_url_code" className="form-control" />
          </AdminField>
          <AdminStatusSelect name="b_status" value={STATUS.ACTIVE} />
        </AdminFormSection>
        <AdminFormSection title="Media" description="Featured image.">
          <AdminImageField name="img" label="Image" folder="blogs" />
        </AdminFormSection>
        <AdminFormSection title="Content" description="Write and format your article.">
          <AdminField label="Body" span={12}><BlogBodyEditor /></AdminField>
        </AdminFormSection>
        <AdminFormActions backHref="/admin/blog">
          <SubmitButton />
        </AdminFormActions>
      </AdminForm>
    </>
  );
}
