import { createPublicClient } from "@/lib/supabase/server";
import { BlogListing } from "@/components/BlogListing";
import { getLocale } from "@/lib/i18n/locale";
import { getDictionary, translate } from "@/lib/i18n/dictionaries";

export default async function BlogPage() {
  const supabase = createPublicClient();
  const locale = await getLocale();
  const dict = await getDictionary(locale);
  const t = (key: string) => translate(dict, key);

  const { data: rawBlogs } = await supabase
    .from("blogs")
    .select("*")
    .eq("b_status", 1)
    .order("created_at", { ascending: false });

  const blogs = rawBlogs ?? [];
  return (
    <main className="blog-page">
      <div className="blog-page-shell">
        <header className="blog-page-heading">
          <h1>{t("edu4uBlog")}</h1>
          <p>{t("blogIntro")}</p>
        </header>
        <BlogListing blogs={blogs} />
      </div>
    </main>
  );
}
