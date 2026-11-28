import { ArrowLeft } from "@phosphor-icons/react/dist/ssr";
import { notFound } from "next/navigation";
import Link from "next/link";
import { createPublicClient } from "@/lib/supabase/server";
import { CDN } from "@/lib/cdn";
import {
  BlogDetailsSidebar,
  BlogDetailsPathwayCTA,
  BlogDetailsRelated,
} from "@/components/BlogDetailsSidebar";
import { BlogDetailsShareBar } from "@/components/BlogDetailsShare";
import { getLocale } from "@/lib/i18n/locale";
import { getDictionary, translate } from "@/lib/i18n/dictionaries";

type Params = { url: string };

type RelatedBlog = {
  b_id: number;
  b_url_code: string;
  b_title: string;
  b_img: string;
  created_at: string;
};

function formatDate(dateStr: string): string {
  const d = new Date(dateStr);
  const day = d.getDate().toString().padStart(2, "0");
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${day} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

function estimateReadMinutes(html: string): number {
  const text = html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  const words = text ? text.split(" ").length : 0;
  return Math.max(1, Math.ceil(words / 200));
}

export default async function BlogDetailsPage({ params }: { params: Promise<Params> }) {
  const { url } = await params;
  const supabase = createPublicClient();
  const locale = await getLocale();
  const dict = await getDictionary(locale);
  const t = (key: string, fallback?: string) => translate(dict, key, fallback);

  const { data: rawBlog } = await supabase
    .from("blogs")
    .select("*")
    .eq("b_url_code", url)
    .eq("b_status", 1)
    .single();

  if (!rawBlog) {
    notFound();
  }

  const blog = rawBlog;
  const publishedAt = blog.updated_at ?? blog.created_at;
  const readMinutes = estimateReadMinutes(String(blog.b_content ?? ""));
  const pageUrl = `https://edu4u.world/blog-details/${url}`;

  const { data: relatedRaw } = await supabase
    .from("blogs")
    .select("b_id,b_url_code,b_title,b_img,created_at")
    .eq("b_status", 1)
    .neq("b_id", blog.b_id)
    .order("created_at", { ascending: false })
    .limit(3);

  const related = (relatedRaw ?? []) as RelatedBlog[];

  return (
    <main className="blog-details-page">
      <div className="blog-details-header">
        <div className="blog-details-shell">
          <Link href="/blog" className="blog-details-back">
            <ArrowLeft weight="light" size={20} aria-hidden />
            <span>{t("edu4uBlog")}</span>
          </Link>
        </div>
      </div>

      <div className="blog-details-shell blog-details-layout">
        <article className="blog-details-article">
          <header className="blog-details-article-header">
            <span className="blog-details-eyebrow">{t("studentStory", "Student story")}</span>
            <h1>{blog.b_title}</h1>
            <div className="blog-details-meta">
              <time dateTime={publishedAt}>{formatDate(publishedAt)}</time>
              <span aria-hidden>·</span>
              <span>
                {readMinutes} {t("minRead", "min read")}
              </span>
            </div>
          </header>

          <figure className="blog-details-figure">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`${CDN}/images/blogs/${blog.b_img}`}
              className="blog-details-img"
              alt={blog.b_title}
            />
          </figure>

          <div className="blog-details-mobile-cta">
            <BlogDetailsSidebar pageUrl={pageUrl} variant="cta" />
          </div>

          <div
            className="blog-details-content"
            dangerouslySetInnerHTML={{ __html: blog.b_content }}
          />

          <footer className="blog-details-article-footer">
            <BlogDetailsShareBar pageUrl={pageUrl} />
          </footer>
        </article>

        <aside className="blog-details-aside" aria-label={t("exploreMore", "Explore more")}>
          <BlogDetailsSidebar pageUrl={pageUrl} related={related} />
        </aside>
      </div>

      {related.length > 0 && (
        <section className="blog-details-related-section" aria-labelledby="blog-related-heading">
          <div className="blog-details-shell">
            <div className="blog-details-related-heading">
              <h2 id="blog-related-heading">{t("relatedPosts", "More from the journal")}</h2>
              <Link href="/blog" className="blog-details-related-all">
                {t("blogAllArticles", "All articles")}
              </Link>
            </div>
            <BlogDetailsRelated posts={related} />
          </div>
        </section>
      )}

      <div className="blog-details-cta-wrap">
        <BlogDetailsPathwayCTA imgSrc="/images/assets/girl_light_bulb_wave.png?v=4" />
      </div>
    </main>
  );
}
