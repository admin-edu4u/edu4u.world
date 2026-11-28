# Daily promotion popup

The highest-priority active, valid banner is rendered by the public site layout, so a visitor can enter through any public slug. Closing it, pressing Escape, or dismissing its backdrop hides the entire promotion for the remainder of the Malaysia calendar day. It does not advance to another banner.

Dismissal is stored per browser/origin in localStorage, with a site-wide cookie fallback. It survives reloads, other pages, new tabs, and closing/reopening the browser. Open tabs synchronize dismissal through storage events. A new calendar day is eligible again on a page visit or when returning focus to the site. No login is required and signed-in visitors follow the same policy. Admin pages are outside the public layout.

Changes: `src/components/HomePopups.tsx`, `src/app/(site)/layout.tsx`, and removal of the homepage-only popup query/render from `src/app/(site)/page.tsx`. Existing unrelated-page test scripts suppress campaign overlays as test setup; the popup has dedicated coverage in `ui-audit/popup-daily.mjs`.

Verified: typecheck, scoped lint, production build; Playwright direct entry at `/`, `/explore/course`, `/university/apu`, `/visit-campus`; dismissal, reload, new tabs, cross-tab synchronization, Escape, Malaysia-midnight reset, and cookie persistence with localStorage blocked. No database writes or deployment.

Run from `web` with an existing Playwright installation:

```sh
UI_BASE_URL=http://localhost:3001 node ui-audit/popup-daily.mjs
```

Set `PLAYWRIGHT_MODULE` if Playwright is installed outside this app. Tests require an active promotion and the sample APU route. Browser storage clearing, a different browser, or a different origin starts a new visitor state.
