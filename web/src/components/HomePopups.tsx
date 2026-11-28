"use client";

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";

export type HomePopupItem = {
  id: number;
  img: string;
  url: string;
};

type Props = { items: HomePopupItem[] };
const DISMISS_KEY = "edu4u_promotion_dismissed_day";
const DISMISS_EVENT = "edu4u:promotion-dismissed";
let dismissedInMemory = "";

function today() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
}

function isDismissed() {
  const day = today();
  if (dismissedInMemory === day) return true;
  try {
    if (localStorage.getItem(DISMISS_KEY) === day) return true;
  } catch { /* Cookies still preserve dismissal when local storage is unavailable. */ }
  return document.cookie.split("; ").some((cookie) => cookie === `${DISMISS_KEY}=${encodeURIComponent(day)}`);
}

function subscribe(onChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === DISMISS_KEY || event.key === null) onChange();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(DISMISS_EVENT, onChange);
  window.addEventListener("focus", onChange);
  window.addEventListener("pageshow", onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(DISMISS_EVENT, onChange);
    window.removeEventListener("focus", onChange);
    window.removeEventListener("pageshow", onChange);
  };
}

export function HomePopups({ items }: Props) {
  const pathname = usePathname();
  const dismissed = useSyncExternalStore(subscribe, isDismissed, () => true);
  const closeRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const item = items[0];
  const open = Boolean(item) && !dismissed;

  const dismiss = useCallback(() => {
    const day = today();
    dismissedInMemory = day;
    try { localStorage.setItem(DISMISS_KEY, day); } catch { /* Fall back to the site-wide cookie. */ }
    document.cookie = `${DISMISS_KEY}=${encodeURIComponent(day)}; Path=/; Max-Age=172800; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
    window.dispatchEvent(new Event(DISMISS_EVENT));
  }, []);

  // Recheck the day when navigating without reloading the shared layout.
  useEffect(() => { window.dispatchEvent(new Event(DISMISS_EVENT)); }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismiss();
      if (event.key === "Tab") {
        const controls = popupRef.current?.querySelectorAll<HTMLElement>("button, a[href]");
        if (!controls?.length) return;
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, [open, dismiss]);

  if (!open || !item) return null;
  return (
    <div className="home-popup-overlay" role="dialog" aria-modal="true" aria-label="Promotion" onClick={(event) => { if (event.target === event.currentTarget) dismiss(); }}>
      <div className="home-popup" ref={popupRef}>
        <button ref={closeRef} type="button" className="home-popup-close" aria-label="Close" onClick={dismiss}>×</button>
        <a href={item.url} target="_blank" rel="noopener noreferrer">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={item.img} alt="" />
        </a>
      </div>
    </div>
  );
}
