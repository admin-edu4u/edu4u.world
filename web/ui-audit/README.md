# Edu4u UI audit — 20 November 2026

Scope: incremental frontend polish. Existing branding, navigation design, route destinations, API requests, validation rules, database queries, and dependencies are preserved. No deployment or application submission was performed. Existing unrelated working-tree changes were left intact.

## Changes

| File | Changes |
| --- | --- |
| `src/app/globals.css` | Scoped shared gutters/content width, readable listing cards, mobile layouts, logo containment, focus states, detail typography, form sizing, CTA visibility, and content-driven mobile/tablet banner height. |
| `src/app/(site)/layout.tsx` | Public-site scope class; admin styles remain outside this scope. |
| `src/app/(site)/explore/ExploreClient.tsx` | Full course titles, explicit image dimensions, lazy logos, search inputs, page headings, loading semantics, unique scholarship applicability attributes, and valid linked-card markup. |
| `src/app/(site)/course-details/[url]/page.tsx` | Detail scope, semantic title/section headings, readable rich-text scope. |
| `src/app/(site)/scholarship/[url]/page.tsx` | Detail scope, title/section headings, rich-text scope; responsive metadata alignment. |
| `src/app/(site)/university/[code]/page.tsx` | Detail scope and title/section headings. |
| `src/app/(site)/course-application/[url]/page.tsx` | Shared form-page container scope. |
| `src/app/(site)/course-application/[url]/CourseApplicationForm.tsx` | Associated field labels, autofill hints, numeric birthday keyboards, semantic sections, focused/announced request errors. |
| `src/components/ui/SearchableSelect.tsx` | Optional ID and accessible-name props for labels, without changing selection behavior. |
| `src/app/(site)/page.tsx` | Native keyboard-operable Pathway360 buttons using the existing modal handler. |
| `ui-audit/responsive.mjs` | Reusable read-only Playwright smoke test; no added package dependency. |

## Verified

- Production build: passed (`npm run build --prefix web`), after retrying Next.js's one-time upgrade-advisory stop. Initial sandbox build also required local networking for the existing Cloudflare configuration.
- Typecheck: passed (`npm run typecheck --prefix web`).
- Next.js dev diagnostics: no compilation issues, config errors, or session errors.
- Playwright: homepage, three listing pages plus one live university, course, scholarship and course-application page at **320, 375, 390, 430, 768, 1024, 1440, 1920px**: 64 route/viewport checks on the production build.
- No document horizontal overflow at those sizes; listing titles are not clipped; listing logo frames use `object-fit: contain`; no nested card buttons. Single-column phone cards, two-column tablet/desktop results, bounded desktop page width.
- Listing search, no-results state, clearing search, sort changes, filter selection and reset.
- Application label targeting, dropdown selection, same-address toggle and native required-field validation. No application submitted.
- Pathway360 CTA opens its existing modal with Enter.
- Screenshots at 375, 768 and 1440px; visual review of card readability, detail hierarchy, logos, and form controls. Homepage banner copy fits its frame at all eight sizes.

## Remaining issues and limits

- Repository-wide lint **fails**: 5,724 errors and 91,225 warnings, largely bundled legacy JavaScript plus existing source issues. Scoped lint of the nine touched TSX files returns seven pre-existing `react-hooks/set-state-in-effect` errors (three in ExploreClient, four in SearchableSelect), plus five existing raw-image warnings. The original versions were separately linted to confirm those seven errors existed before this change. No broad lint cleanup or dependency refactor was attempted.
- The installed Next.js version emits a known-security-vulnerability upgrade advisory. No framework upgrade was included in this UI-only task.
- Existing content/data issues remain: scholarship study fields display raw IDs; some scholarship content has test titles and densely formatted imported HTML. Course duration/intake formatting was corrected in the follow-up repairs. See [REPAIRS.md](REPAIRS.md) for the current gallery, filter-row, course-detail and Visit Campus fixes.
- Existing filters are not persisted to the URL, and large result sets remain unpaginated; changing fetching/navigation behavior was outside this incremental presentation pass.
- Automated coverage uses Chrome with viewport emulation, not physical iOS/Android devices, Safari, Firefox, or assistive technology. Full submission/email delivery, authenticated application flows, and backend writes were not tested.
- Screenshots cover sampled records, not every CMS entry or translation. University gallery thumbnails intentionally scroll within their own strip.

## Re-run

Start the app from `web` (`npm run dev`, or `npm run build` followed by `npm run start`). Then:

```sh
node ui-audit/responsive.mjs
```

The script uses an existing Playwright installation and Chrome. If Playwright is not resolvable from the project, set `PLAYWRIGHT_MODULE` to its installed module path. Optional settings: `UI_BASE_URL` (default `http://localhost:3000`) and `UI_AUDIT_OUTPUT` (default `/tmp/edu4u-ui-audit`). It dynamically selects live detail links; tests assume English locale and at least one result per listing. It writes screenshots and `results.json` locally, never submits an application, and does not change repository dependencies.
