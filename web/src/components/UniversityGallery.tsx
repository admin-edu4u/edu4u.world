"use client";

import { CaretLeft, CaretRight, X } from "@phosphor-icons/react/dist/ssr";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/LocaleProvider";

export function UniversityGallery({ images, name }: { images: string[]; name: string }) {
  const t = useT();
  const [active, setActive] = useState(0);
  const trackRef = useRef<HTMLDivElement>(null);
  const thumbsRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const previousOverflow = useRef<string | null>(null);

  useEffect(() => () => {
    if (previousOverflow.current !== null) document.body.style.overflow = previousOverflow.current;
  }, []);

  function updateActive(index: number) {
    setActive(index);
    const thumbs = thumbsRef.current;
    const button = thumbs?.children[index] as HTMLElement | undefined;
    if (thumbs && button) {
      if (button.offsetLeft < thumbs.scrollLeft) thumbs.scrollLeft = button.offsetLeft;
      else if (button.offsetLeft + button.offsetWidth > thumbs.scrollLeft + thumbs.clientWidth) {
        thumbs.scrollLeft = button.offsetLeft + button.offsetWidth - thumbs.clientWidth;
      }
    }
  }

  function select(index: number) {
    const next = (index + images.length) % images.length;
    updateActive(next);
    const track = trackRef.current;
    if (track) track.scrollTo({ left: next * track.clientWidth, behavior: "instant" });
  }

  function openViewer() {
    dialogRef.current?.showModal();
    previousOverflow.current = document.body.style.overflow;
    document.body.style.overflow = "hidden";
  }

  function restoreScroll() {
    if (previousOverflow.current !== null) {
      document.body.style.overflow = previousOverflow.current;
      previousOverflow.current = null;
    }
  }

  function onArrowKey(event: React.KeyboardEvent<HTMLElement>) {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      select(active + (event.key === "ArrowRight" ? 1 : -1));
    }
  }

  const navigation = (className: string) => images.length > 1 ? (
    <>
      <button type="button" className={`${className} university-gallery-prev`} aria-label={t("galleryPrevious")} onClick={() => select(active - 1)}>
        <CaretLeft size={24} aria-hidden />
      </button>
      <button type="button" className={`${className} university-gallery-next`} aria-label={t("galleryNext")} onClick={() => select(active + 1)}>
        <CaretRight size={24} aria-hidden />
      </button>
    </>
  ) : null;

  if (!images.length) return null;

  return (
    <section className="university-gallery mb-20" aria-label={`${name} ${t("galleryPhotos")}`} onKeyDown={onArrowKey}>
      <div className="university-gallery-stage">
        <div
          className="university-gallery-track"
          ref={trackRef}
          onScroll={(event) => {
            const track = event.currentTarget;
            updateActive(Math.min(images.length - 1, Math.round(track.scrollLeft / track.clientWidth)));
          }}
        >
          {images.map((src, index) => (
            <button type="button" key={`${src}-${index}`} className="university-gallery-slide" onClick={openViewer} tabIndex={index === active ? 0 : -1} aria-label={`${t("galleryEnlarge")} ${index + 1}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} className="uni-img-slider" alt={`${name} — ${index + 1}`} width={1440} height={420} loading={index === 0 ? "eager" : "lazy"} />
            </button>
          ))}
        </div>
        {navigation("university-gallery-arrow")}
        <span className="university-gallery-count" aria-live="polite" aria-atomic="true">{active + 1} / {images.length}</span>
      </div>
      {images.length > 1 && (
        <div className="mw-1200 mx-auto px-5 px-lg-0">
          <div className="university-gallery-thumbs" ref={thumbsRef}>
            {images.map((src, index) => (
              <button type="button" key={`${src}-${index}`} className="university-gallery-thumb" aria-label={`${t("galleryPhotos")} ${index + 1}`} aria-pressed={active === index} onClick={() => select(index)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt="" width={120} height={80} loading="lazy" />
              </button>
            ))}
          </div>
        </div>
      )}
      <dialog ref={dialogRef} className="university-gallery-dialog" aria-label={`${name} ${t("galleryPhotos")}`} onClose={restoreScroll} onClick={(event) => { if (event.target === event.currentTarget) dialogRef.current?.close(); }}>
        <div className="university-gallery-viewer">
          <button type="button" className="university-gallery-arrow university-gallery-close" aria-label={t("galleryClose")} onClick={() => dialogRef.current?.close()}><X size={24} aria-hidden /></button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={images[active]} alt={`${name} — ${active + 1}`} width={1440} height={960} />
          {navigation("university-gallery-arrow")}
          <span className="university-gallery-count">{active + 1} / {images.length}</span>
        </div>
      </dialog>
    </section>
  );
}
