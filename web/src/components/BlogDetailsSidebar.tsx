"use client";

import Link from "next/link";
import { CDN } from "@/lib/cdn";
import { BlogDetailsShareBar } from "@/components/BlogDetailsShare";
import { GraduationCap, ArrowRight } from "@phosphor-icons/react/dist/ssr";
import { useT } from "@/components/LocaleProvider";

type RelatedPost = {
  b_id: number;
  b_url_code: string;
  b_title: string;
  b_img: string;
  created_at: string;
};

type Props = {
  pageUrl: string;
  related?: RelatedPost[];
  variant?: "full" | "cta";
};

function formatDate(dateStr: string): string {
  const d = new Date(dateStr);
  const day = d.getDate().toString().padStart(2, "0");
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${day} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

function openPathwayModal() {
  window.dispatchEvent(new CustomEvent("edu4u:open-modal", { detail: { kind: "pathway" } }));
}

export function BlogDetailsSidebar({ pageUrl, related = [], variant = "full" }: Props) {
  const t = useT();

  return (
    <div className={`blog-details-rail${variant === "cta" ? " blog-details-rail--cta-only" : ""}`}>
      <div className="blog-details-cta-card">
        <div className="blog-details-cta-icon" aria-hidden>
          <GraduationCap size={22} weight="fill" />
        </div>
        <p>{t("blogDesc")}</p>
        <button type="button" className="blog-details-cta-btn" onClick={openPathwayModal}>
          {t("registerNow")}
        </button>
      </div>

      {variant === "full" && (
        <>
          <div className="blog-details-aside-share">
            <BlogDetailsShareBar pageUrl={pageUrl} />
          </div>

          {related.length > 0 && (
            <div className="blog-details-aside-related">
              <h2>{t("relatedPosts", "More from the journal")}</h2>
              <ul>
                {related.map((post) => (
                  <li key={post.b_id}>
                    <Link href={`/blog-details/${post.b_url_code}`} className="blog-details-aside-related-link">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`${CDN}/images/blogs/${post.b_img}`}
                        alt=""
                        width={72}
                        height={54}
                      />
                      <span>
                        <time dateTime={post.created_at}>{formatDate(post.created_at)}</time>
                        <strong>{post.b_title}</strong>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function BlogDetailsRelated({ posts }: { posts: RelatedPost[] }) {
  return (
    <div className="blog-details-related-grid">
      {posts.map((post) => (
        <article key={post.b_id} className="blog-details-related-card">
          <Link href={`/blog-details/${post.b_url_code}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`${CDN}/images/blogs/${post.b_img}`}
              alt={post.b_title}
              width={640}
              height={400}
              loading="lazy"
            />
            <time dateTime={post.created_at}>{formatDate(post.created_at)}</time>
            <h3>{post.b_title}</h3>
          </Link>
        </article>
      ))}
    </div>
  );
}

export function BlogDetailsPathwayCTA({ imgSrc }: { imgSrc: string }) {
  const t = useT();

  return (
    <section className="blog-details-pathway">
      <div className="blog-details-shell blog-details-pathway-inner">
        <div className="blog-details-pathway-copy">
          <h2>{t("blogDesc")}</h2>
          <button type="button" className="blog-details-pathway-btn" onClick={openPathwayModal}>
            {t("registerNow")}
            <ArrowRight size={18} weight="bold" aria-hidden />
          </button>
        </div>
        <div className="blog-details-pathway-media">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={imgSrc} alt="" />
        </div>
      </div>
    </section>
  );
}
