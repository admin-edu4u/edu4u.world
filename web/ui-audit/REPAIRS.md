# University gallery, filters, course details and Visit Campus repairs

Verified locally on 20 November 2026. No deployment, database writes, or live form submissions.

## Changes

- `src/components/UniversityGallery.tsx`: interactive native-scroll gallery with selectable thumbnails, previous/next buttons, keyboard navigation, image counter, and a native enlarged-photo dialog. Supports touch swiping and restores background scrolling when closed.
- `src/app/(site)/university/[code]/page.tsx`: uses the gallery; course links remain dedicated full-page routes. Course-level labels reuse the existing canonical constants.
- `src/app/(site)/explore/ExploreClient.tsx`: combines repeated display labels into one checkbox across desktop/mobile filters, while selecting every original matching record ID. Selection badges count visible groups. Course level options now use the stored course-level IDs.
- `src/app/(site)/course-details/[url]/page.tsx`: compact full-page overview, readable course body, fees/actions sidebar on desktop and prominent actions on mobile. Correctly formats duration stored in months and intake month numbers. Supports the numeric-ID fallback used by university cards. Long university descriptions are available in a disclosure below course content.
- `src/components/CourseCurriculumTabs.tsx`: reliable React curriculum tabs with keyboard navigation and ARIA relationships, replacing dependency on delayed legacy-script initialization.
- `src/app/(site)/visit-campus/page.tsx` and `VisitCampusForm.tsx`: scoped form styling, wider desktop measure, responsive date controls, associated labels, meaningful title, accessible visitor-count buttons, and request-error announcements.
- `src/app/globals.css`: scoped gallery/course/form styling and a public-site-only document-scrolling fix. The fixed-height body previously created a separate scroll container; public pages now scroll normally through the footer.
- `src/lib/i18n/dictionaries/{en,bm,ch}.json`: localized gallery, visit-form, and university-section labels.
- `ui-audit/interactions.mjs`: reusable browser regression checks.

## Verification

- Next.js production build passed; TypeScript passed. The existing 64-case responsive matrix also passed against the final production build.
- Lint passed for both new components, the rewritten course page, Visit Campus page/form, and the new interaction test.
- ExploreClient still has the three pre-existing `react-hooks/set-state-in-effect` errors; the university page has one existing raw-image warning. Repository-wide legacy lint issues from the earlier audit remain outside these repairs.
- Chrome/Playwright: gallery thumbnail selection, previous/next wraparound, native scrolling, enlarged viewer, Escape/arrow keys, scroll restoration, and an actual CDP touch swipe.
- University course-card click opens its dedicated `/course-details/...` route with the expected heading and no dialog.
- No repeated labels within each desktop filter group across Universities, Courses and Scholarships; mobile field groups checked as well. Selecting a grouped duplicate sends all matching IDs and displays a single selection badge.
- Course detail and Visit Campus checked at 320, 375, 390, 430, 768, 1024, 1440 and 1920px. No document horizontal overflow. Form controls, native required validation, curriculum selection, and document scrolling checked without submissions.
- Screenshots visually reviewed on mobile, tablet and desktop, including full-page content after fixing document scrolling.
- Next.js runtime diagnostics reported no compilation/config/session errors during development; the production interaction checks reported no browser runtime errors.

## Limits

Browser tests use live sample records and Chrome viewport/touch emulation, not physical devices or Safari/Firefox. Imported CMS text and test records are preserved. Backend submission/email delivery was not exercised. These repairs preserve endpoint contracts and stored data; the duplicate-row fix concerns displayed filter choices and their submitted IDs, not a rewrite of endpoint filtering behavior.

## Re-run

With the local app running, from `web`:

```sh
UI_BASE_URL=http://localhost:3001 node ui-audit/interactions.mjs
```

If Playwright is installed elsewhere, set `PLAYWRIGHT_MODULE` to its module path. This uses an existing installation and adds no dependency. The tests assume English locale and sample APU/Cyberjaya records. The earlier responsive matrix remains available in `ui-audit/responsive.mjs`.
