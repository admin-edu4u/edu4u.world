"use client";

import Link from "next/link";
import { CDN } from "@/lib/cdn";
import { useT } from "@/components/LocaleProvider";

type Blog = {
  b_id: number;
  b_url_code: string;
  b_title: string;
  b_img: string;
  b_content: string;
  b_status: number;
  b_is_star: number;
  created_at: string;
};

type Props = { blogs: Blog[] };

function formatDate(dateStr: string): string {
  const d = new Date(dateStr);
  const day = d.getDate().toString().padStart(2, "0");
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${day} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

function stripHtml(html: string): string {
  const entities: Record<string, string> = { nbsp: " ", amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", ndash: "–", mdash: "—" };
  return html.replace(/<[^>]*>/g, " ").replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
    if (code.startsWith("#")) {
      const n = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : match;
    }
    return entities[code.toLowerCase()] ?? match;
  }).replace(/\s+/g, " ").trim();
}

export function BlogListing({ blogs }: Props) {
  const t = useT();
  const article = blogs.find((blog) => blog.b_is_star === 1) ?? blogs[0];
  const visible = blogs.filter((blog) => blog.b_id !== article?.b_id);
  return (
    <>
      {article && <section className="blog-feature" aria-label="Featured articles">
        <Link href={`/blog-details/${article.b_url_code}`} className="blog-feature-link">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`${CDN}/images/blogs/${article.b_img}`} alt={article.b_title} width={1200} height={750} />
          <div className="blog-feature-copy">
            <time dateTime={article.created_at}>{formatDate(article.created_at)}</time>
            <h2>{article.b_title}</h2>
            <p>{stripHtml(article.b_content)}</p>
          </div>
        </Link>
      </section>}
      <section className="blog-articles" aria-label={t("latestBlogs")}>
        <div className="blog-article-grid">
          {visible.map((blog) => <article key={blog.b_id} className="blog-article">
            <Link href={`/blog-details/${blog.b_url_code}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`${CDN}/images/blogs/${blog.b_img}`} alt={blog.b_title} width={1200} height={750} loading="lazy" />
              <time dateTime={blog.created_at}>{formatDate(blog.created_at)}</time>
              <h3>{blog.b_title}</h3>
              <p>{stripHtml(blog.b_content)}</p>
            </Link>
          </article>)}
        </div>
        {!blogs.length && <p className="blog-empty">{t("noBlogs")}</p>}
      </section>
    </>
  );
}
