import { BlogBodyEditor } from "@/components/admin/BlogBodyEditor";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/admin/auth";
import { createServiceClient } from "@/lib/supabase/server";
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
import { saveBlog } from "../actions";

export default async function EditBlogPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const supabase = createServiceClient();
  const { data: blog } = await supabase.from("blogs").select("*").eq("b_id", Number(id)).maybeSingle();
  if (!blog) notFound();

  return (
    <>
      <AdminPageHeader title="Edit blog" />
      <AdminForm action={saveBlog} encType="multipart/form-data">
        <input type="hidden" name="b_id" value={blog.b_id} />
        <AdminFormSection title="Basics" description="Title, URL, and status.">
          <AdminField label="Title" span={8}><input name="b_title" className="form-control" required defaultValue={blog.b_title || ""} /></AdminField>
          <AdminField label="URL code" span={8}>
            <input name="b_url_code" className="form-control" defaultValue={blog.b_url_code || ""} />
          </AdminField>
          <AdminStatusSelect name="b_status" value={blog.b_status} />
        </AdminFormSection>
        <AdminFormSection title="Media" description="Featured image.">
          <AdminImageField name="img" label="Replace image" folder="blogs" filename={blog.b_img} />
        </AdminFormSection>
        <AdminFormSection title="Content" description="Write and format your article.">
          <AdminField label="Body" span={12}><BlogBodyEditor defaultValue={blog.b_content || ""} /></AdminField>
        </AdminFormSection>
        <AdminFormActions backHref="/admin/blog">
          <SubmitButton />
        </AdminFormActions>
      </AdminForm>
    </>
  );
}
