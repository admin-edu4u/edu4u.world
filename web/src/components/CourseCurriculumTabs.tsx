"use client";

import { useId, useRef, useState } from "react";

/** Strip pasted bullet glyphs from list items; the browser already draws list markers. */
function stripBulletGlyphs(html: string) {
  return html.replace(
    /(<(?:li|p|div|h[1-6])\b[^>]*>)\s*(?:(?:•|&bull;|&#8226;|&#x2022;)\s*)+/gi,
    "$1",
  );
}

export function CourseCurriculumTabs({ sections }: { sections: { title: string; html: string }[] }) {
  const [active, setActive] = useState(0);
  const id = useId();
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const html = stripBulletGlyphs(sections[active]?.html || "");
  return (
    <div className="course-curriculum">
      <div className="course-curriculum-tabs" role="tablist" aria-label={sections.map((section) => section.title).join(" / ")}>
        {sections.map((section, index) => (
          <button
            key={section.title}
            ref={(button) => { buttons.current[index] = button; }}
            type="button"
            role="tab"
            id={`${id}-tab-${index}`}
            aria-controls={`${id}-panel`}
            aria-selected={active === index}
            tabIndex={active === index ? 0 : -1}
            onClick={() => setActive(index)}
            onKeyDown={(event) => {
              let next = index;
              if (event.key === "ArrowRight") next = (index + 1) % sections.length;
              else if (event.key === "ArrowLeft") next = (index - 1 + sections.length) % sections.length;
              else if (event.key === "Home") next = 0;
              else if (event.key === "End") next = sections.length - 1;
              else return;
              event.preventDefault();
              setActive(next);
              buttons.current[next]?.focus();
            }}
          >{section.title}</button>
        ))}
      </div>
      <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${active}`} tabIndex={0} className="edu-rich-text" dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}
