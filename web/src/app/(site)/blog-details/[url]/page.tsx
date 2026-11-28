import { ArrowLeft } from "@phosphor-icons/react/dist/ssr";
import { notFound } from "next/navigation";
import Link from "next/link";
import { createPublicClient } from "@/lib/supabase/server";
import { CDN } from "@/lib/cdn";
import { BlogDetailsSidebar, BlogDetailsPathwayCTA } from "@/components/BlogDetailsSidebar";
import { getLocale } from "@/lib/i18n/locale";
import { getDictionary, translate } from "@/lib/i18n/dictionaries";

type Params = { url: string };

function formatDate(dateStr: string): string {
  const d = new Date(dateStr);
  const day = d.getDate().toString().padStart(2, "0");
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${day} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

export default async function BlogDetailsPage({ params }: { params: Promise<Params> }) {
  const { url } = await params;
  const supabase = createPublicClient();
  const locale = await getLocale();
  const dict = await getDictionary(locale);
  const t = (key: string) => translate(dict, key);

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

  const pageUrl = `https://edu4u.world/blog-details/${url}`;

  return (
    <main className="blog-details-page">
      <div className="blog-details-header">
        <div className="blog-details-shell">
          <Link href="/blog" className="blog-details-back">
            <ArrowLeft weight="light" size={20} aria-hidden />
            <span>{t("edu4uBlog")}</span>
          </Link>
          <span className="blog-details-kicker">Edu4u Journal</span>
        </div>
      </div>

      <div className="blog-details-shell blog-details-layout">
        <article className="blog-details-article">
          <header className="blog-details-article-header">
            <span className="blog-details-eyebrow">Student story</span>
            <h1>{blog.b_title}</h1>
            <time dateTime={blog.updated_at ?? blog.created_at}>
              {formatDate(blog.updated_at ?? blog.created_at)}
            </time>
          </header>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`${CDN}/images/blogs/${blog.b_img}`}
            className="blog-details-img"
            alt={blog.b_title}
          />
          <div className="blog-details-content" dangerouslySetInnerHTML={{ __html: blog.b_content }} />
        </article>

        <aside className="blog-details-aside">
          <BlogDetailsSidebar pageUrl={pageUrl} />
        </aside>
      </div>

      <div className="blog-details-cta-wrap">
        <BlogDetailsPathwayCTA imgSrc="/images/assets/girl_light_bulb.png" />
      </div>
    </main>
  );
}
