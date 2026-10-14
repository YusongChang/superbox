# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Student-facing video course platform (看課系統) for two brands: **超級函授 (superbox)** and **金榜函授 (easylearn)**. Nuxt 4 (source under `app/`), Vue 3, PrimeVue 4 (Aura theme) + Tailwind, Pinia with `pinia-plugin-persistedstate`, Video.js, Vitest. UI text and code comments are in Traditional Chinese — keep that convention.

## Commands

The lockfile is `pnpm-lock.yaml` (README says `npm`, but use pnpm).

```bash
pnpm install          # also runs `nuxt prepare` (generates .nuxt/, needed by eslint config)
pnpm dev              # dev server on :3000
pnpm build            # production build → .output/
pnpm test             # vitest run (all tests)
pnpm vitest run tests/unit/stores/auth.test.ts   # single file
pnpm vitest run -t "setForcedSiteId"             # single test by name
pnpm lint             # eslint . (@nuxt/eslint, TS enabled)
```

Tests run in the `nuxt` vitest environment (happy-dom) via `@nuxt/test-utils`, so auto-imports work in tests. Components that call the backend are tested by `vi.mock('~/composables/useBackendApi', ...)`; the auth store is tested with `vi.mock('axios')`.

Production runs `.output/server/index.mjs` under PM2 in cluster mode (`ecosystem.config.cjs`, cwd `/var/www/frontend/web`, 127.0.0.1:3000 behind Nginx). Bump `version` in `app/app.config.ts` on release.

Prettier: no semicolons, single quotes, trailing commas, width 100.

## Architecture: multi-domain routing and auth

This is the part that needs several files to understand. The app is deployed on many hostnames under `aivod.com.tw` and its behavior depends on the hostname:

| Hostname prefix | Role |
|---|---|
| `superbox` / `easylearn` | **Main entry site** — only `/login` is allowed; every other path redirects to login |
| `superpoc` / `easypoc` | **POC entry site** — same as main entry, maps to superbox/easylearn brand, always uses POC API |
| `superbox1`–`10` / `easylearn1`–`10` | **Shard sites** — where logged-in users actually use the app. `/login` is forbidden here. **Site 7 does not exist** and is excluded everywhere |
| `localhost` / `127.0.0.1` | Local dev — no domain restrictions |

In dev, `<prefix>.localhost:3000` (e.g. `superbox3.localhost`) emulates each domain.

**Login flow** (`app/stores/auth.ts`, `app/middleware/brand.global.ts`):
1. User logs in on the main/POC entry site.
2. `performSiteRedirect` picks a shard: `assign-site` API on `cms89.aivod.com.tw:4431` → fallback by server IP suffix (`/api/server-ip`: `.80` → sites 1–3, `.90` → 4–6, else random excluding 7). A `?ch=N` query on the entry site forces a shard.
3. Redirects to `https://<brand><siteId>.aivod.com.tw?token=...&user=<base64(encodeURIComponent(JSON))>`.
4. On the shard, `brand.global.ts` (client only) calls `loginWithToken`, verifies via heartbeat, strips the params with `history.replaceState`, and goes to `/myCourses`.
5. `plugins/auth-heartbeat.client.ts` re-verifies the token every 5 min, **only on shard domains**. Network/5xx errors keep the session; 401 opens the global session-expired dialog in `app.vue`; 403/`error_code != 0` logs out.

`brand.global.ts` has a sessionStorage circuit breaker (`auth_redirect_count`, max 3) to prevent redirect loops, and returns early when `import.meta.test` is set.

**State persistence:** the auth store persists to a host-only **cookie** (so SSR sees it; no `domain` set, so identity is isolated per hostname). The `course` store persists `activeVideoFile` to localStorage; `ui` persists `isSidebarCollapsed` to localStorage; `currentSubject` persists `classId` / `subjectId` to localStorage. The `speed` store persists `lastSpeedMbps` and `hasAutoTested` through the pinia-persistedstate Nuxt plugin's default storage, which is a cookie (it sets no `storage` option). `logout()` also clears course/favorite caches, the speed store, the redirect counter, and the current class/subject (`currentSubject`) — keep that in sync when adding new cached user data.

## Architecture: API layer

- **`useBackendApi()`** (`app/composables/useBackendApi.ts`) — the axios client used for almost all data calls. Base URL is `https://<apiDomainPrefix>.aivod.com.tw/backend/api`, with Bearer token and a 401 → `triggerSessionExpired` interceptor.
- **`useApiRoute()`** computes `apiDomainPrefix`: POC and main entry sites use their own prefix; shard sites use `apiDomains[brand][apiEnvironment]` from `app/app.config.ts`, appending the site number only in `production`. Switching `apiEnvironment` to `'test'` points shard sites at superpoc/easypoc.
- `useApi()` (base `/api`) targets the local Nitro server. The only server routes are `server/api/server-ip.get.ts` and `server/api/speedtest.get.ts` (rate-limited redirect to Cloudflare's speed test).
- `server/plugins/error-handler.ts` registers async no-op Nitro hooks on purpose — it works around a hookable/Nitro crash (`.catch` on undefined). Don't remove it; `hookable` is also pinned via `overrides` and inlined in `nitro.externals`.

## Client-side caches

`app/composables/use*Cache.ts` (course, favorite, progress, announcement, notification) cache API data in localStorage, LZ-compressed via `app/utils/compression.ts`. They use module-level refs/promises so concurrent callers share one in-flight request (same pattern as `courseStore.fetchCourses`). `app.vue` shows a fullscreen overlay while course/favorite caches sync.

## Pages

`/login`, `/myCourses` (course list), `/courses/[classId]/[id]` (player: video, outline, notes, quizzes, subtitles, AI assistant). The student area is split into six pages, each with `middleware: 'auth'`; each wraps one tab component from `app/components/student-area/` in `components/ui/StudentAreaPage.vue` (title, sync mask, content card; it runs `useStudentAreaSync`):

- `/watch-history` → `WatchHistoryTab`
- `/favorites` → `SavedCoursesTab`
- `/ai-history` → `AiHistoryTab`
- `/quiz-history` → `QuizHistoryTab`
- `/my-notes` → `MyNotesTab`
- `/learning-report` → `DiagnosisTab`

`StudentAreaPage.vue` also hides each tab component's own `.tab-title` and `.tab-description` with a `:deep` rule, because `PageHero` supplies the heading. When the tabs are next edited, remove those headings from the tab components and remove that rule.

Legacy URLs are redirect-only pages with no content. `/student-area?tab=…` redirects to the matching page via `studentAreaRedirect` (`app/utils/legacyRoutes.ts`). `/announcements`, `/notifications` and `/notifications/:id` redirect to `/myCourses?dialog=…[&dialogId=…]` via `dialogRedirect`; announcements and notifications are dialogs, not pages (see the app shell section). A new page needs `middleware: 'auth'` and an entry in `NAV_ITEMS`.

Components are grouped by page in `app/components/<area>/`. Branding (title, favicon) comes from `app.config.ts` `brands` via `authStore.websiteProperties`.

## App shell

`app/layouts/default.vue` renders the sidebar rail, top bar, the page slot and the footer, plus a PrimeVue `Drawer` and the two dialogs. Shell components live in `app/components/shell/`:

- `AppSidebar.vue` — renders `NAV_ITEMS` from `app/constants/navigation.ts`, the single source for navigation. The 觀看課程 item links to the current subject's player path and falls back to `/myCourses`.
- `AppTopbar.vue` — menu button, brand, `SubjectSwitcher.vue`, speed test, notification and announcement buttons, greeting and logout.
- `AnnouncementsDialog.vue` and `NotificationsDialog.vue` — opened from the top bar.

`useUiStore` (`app/stores/ui.ts`) holds `isSidebarCollapsed` (persisted to localStorage), `isMobileNavOpen`, and dialog state: `activeDialog`, `dialogTargetId`, with `openDialog()` and `closeDialog()`. `useDialogQuery()` is called once in the layout and opens the dialog named in the URL (`?dialog=`), then clears those query params. On mobile (≤768px) and in theatre mode (the `theater-mode` state set by the player page), the rail is hidden and navigation moves to the drawer, which the top-bar menu button opens. `plugins/current-subject.client.ts` records the class and subject on every successful navigation to a `/courses/…` route into `useCurrentSubjectStore` (`app/stores/currentSubject.ts`). The top-bar subject switcher and the sidebar's 觀看課程 link read that store; switching subject navigates to the player route and does not write the store directly.

Layout rules that matter for future edits:

- The player's simulated fullscreen is `position: fixed; z-index: 9999`. No ancestor of the layout's `<slot />` (`.app-shell`, `.shell-column`, `.layout-main`) may create a stacking context or containing block: no `position` with `z-index`, `transform`, `filter`, `contain`, or `overflow`. Those layers use flex only.
- Shell layers stay below 9999: rail z-index 90, top bar 100, PrimeVue overlays 1001 and up.
- The top bar is not sticky on `/courses/` routes (`is-player-route`), because the player's own sticky outline and high z-index elements would overlap it.
- While `uiStore.activeDialog` is set, the layout registers a document-level keydown listener that stops every key except Escape from reaching the player's window-level shortcut handler; keep that guard when changing dialogs.
- State restored from localStorage (sidebar collapsed, current subject) is only used after mount. The server cannot see localStorage, so anything in a server-rendered template that depends on these values must wait until the component has mounted (see the mounted flag in `AppSidebar.vue`); otherwise the first client render will not match the server HTML.
- Page content renders inside `.layout-main` (max-width 1400px; full width in theatre mode). In-page overlays and masks stay below z-index 90, the rail's level (the existing sync mask uses 10).
- The top bar is sticky on every non-player route, so sticky elements inside a page must offset by `var(--header-h)`.

**Adding a dialog:** extend `AppDialog` and `APP_DIALOGS` in `app/stores/ui.ts`, and add a top-bar button in `AppTopbar.vue` if it should be reachable from there. Mount the component in `app/layouts/default.vue` inside the existing `<ClientOnly>`, as a sibling of the `Drawer`, never around `<slot />`. Drive its visibility from `uiStore.activeDialog`, not from the route: the URL query can be removed while the dialog stays open (see `AnnouncementsDialog.vue`). Load data on the closed-to-open transition, and discard stale responses with sequence counters as `AnnouncementsDialog.vue` does. Do not set `baseZIndex` or a z-index on the dialog. The layout's document-level keydown guard already protects the player's shortcuts, so do not add a keydown handler of your own.

## Styling

- Colours, radii, shadows and the font stack are CSS variables in `app/assets/styles/tokens.scss`. The header comment maps old hex values to tokens by purpose. Components use `var(--c-*)`, `var(--r-*)` and `var(--sh-*)`.
- Do not add hard-coded hex outside the player (`app/components/player/**` and `app/pages/courses/[classId]/[id].vue`) or the token and theme files. The one sanctioned exception: colours needed in JS (charts) are read from the CSS variables with `getComputedStyle` after mount, and `app/components/student-area/DiagnosisTab.vue` keeps hex values only as the fallback arguments of that lookup.
- Translucent colours use `rgba(var(--c-*-rgb), a)`, for example `rgba(var(--c-highlight-rgb), 0.12)`.
- `--c-highlight` is a marker colour for in-progress, unread and current items. It is not a text colour; use `--c-highlight-dark` for text.
- The PrimeVue theme is `app/theme/preset.ts` (Aura base, deep-blue primary scale). Avoid PrimeVue `severity="warn"` on buttons, badges and tags: the preset leaves it as Aura's orange. Ordinary action buttons take no `severity` (the default is the deep-blue primary); neutral badges and tags use `severity="secondary"`.
- Tailwind colour names are defined in `tailwind.config.ts`: `brand` (DEFAULT, mid, light, xl), `accent` (DEFAULT, vivid, dark, light, xl), `hl` (DEFAULT, light), `ai` (DEFAULT, light), `surface` (DEFAULT, bg, deep), `line` (DEFAULT, light) and `ink` (DEFAULT, 2, muted). They resolve to CSS variables, so opacity modifiers such as `bg-brand/10` produce no styles; use `rgba(var(--c-*-rgb), a)` in `<style>` instead. Use `brand`, not PrimeVue's `primary`, for the deep-blue colour.
- The player (`app/components/player/**` and the player page) has not been migrated to these tokens yet.

## Migration status

The new UI migration is specified in `docs/superpowers/specs/2026-10-13-new-ui-migration-design.md` and planned in `docs/superpowers/plans/2026-10-13-new-ui-migration.md`. Spec 1 (tokens, shell, student-area pages, dialogs) is implemented. Spec 2 (player relayout and colour migration) is not: until it lands, the player keeps its old orange styling inside the navy shell, which the spec accepts as a transitional state. The spec's risk table says the branch does not go live before spec 2 is complete.

## Repository notes

`.gitignore` line 28 is a bare `ui` rule, so git ignores any path segment named `ui`, including `app/components/ui/`. Files there that are already tracked stay tracked. A new file there needs `git add -f` until the rule is narrowed to `/ui/`. ESLint also skips that folder (it reports the files as ignored), so lint it explicitly with `eslint --no-ignore app/components/ui` until the rule is narrowed.
