"use client";

import { useState } from "react";
import { Check, FacebookLogo, LinkSimple, ShareNetwork, TwitterLogo } from "@phosphor-icons/react/dist/ssr";
import { useT } from "@/components/LocaleProvider";

export function BlogDetailsShare() {
  const t = useT();
  const [copied, setCopied] = useState(false);

  async function copyUrl() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button
      type="button"
      className="blog-details-share-btn"
      onClick={copyUrl}
      aria-label={copied ? t("linkCopied", "Link copied") : t("copyLink", "Copy link")}
    >
      {copied ? <Check size={18} weight="bold" aria-hidden /> : <LinkSimple size={18} weight="bold" aria-hidden />}
      <span>{copied ? t("linkCopied", "Link copied") : t("copyLink", "Copy link")}</span>
    </button>
  );
}

type ShareBarProps = {
  pageUrl: string;
};

export function BlogDetailsShareBar({ pageUrl }: ShareBarProps) {
  const t = useT();

  return (
    <div className="blog-details-share-bar">
      <div className="blog-details-share-bar-label">
        <ShareNetwork size={18} weight="bold" aria-hidden />
        <span>{t("sharePost")}</span>
      </div>
      <div className="blog-details-share-actions">
        <a
          href={`https://twitter.com/intent/tweet?url=${encodeURIComponent(pageUrl)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="blog-details-share-icon"
          aria-label="Share on X"
        >
          <TwitterLogo size={18} weight="fill" aria-hidden />
        </a>
        <a
          href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(pageUrl)}&display=popup`}
          target="_blank"
          rel="noopener noreferrer"
          className="blog-details-share-icon"
          aria-label="Share on Facebook"
        >
          <FacebookLogo size={18} weight="fill" aria-hidden />
        </a>
        <BlogDetailsShare />
      </div>
    </div>
  );
}
