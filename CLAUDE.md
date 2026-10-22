# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Student-facing video course platform (看課系統) for two brands: **超級函授 (superbox)** and **金榜函授 (easylearn)**. Nuxt 4 (source under `app/`), Vue 3, PrimeVue 4 (Aura theme) + Tailwind, Pinia with `pinia-plugin-persistedstate`, Video.js, Vitest. UI text and code comments are in Traditional Chinese — keep that convention.

## Commands

The lockfile is `pnpm-lock.yaml` (README says `npm`, but use pnpm). If pnpm is not on PATH, run it as `corepack pnpm@11` (pnpm 9 and 10 fail on this repo's store).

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
4. On the shard, `brand.global.ts` (client only) calls `loginWithToken`, verifies via heartbeat, strips the params with `history.replaceState`, and goes to the player (`resolveLandingPath()` in `app/utils/landingPath.ts`; a `return_to` param still wins). `loginWithToken` clears the current subject, so after a login this is the first class's first subject that has not expired; when an already logged-in user opens `/` (or `/login`, which redirects to `/`) on a shard or on localhost, a remembered current subject that still exists and has not expired is used instead. `/myCourses` is the fallback when there is no such subject or the course list fails to load. On the server an authenticated `/` only renders `pages/index.vue` (a spinner); the redirect happens when the middleware runs again on the client.
5. `plugins/auth-heartbeat.client.ts` re-verifies the token every 5 min, **only on shard domains**. Network/5xx errors keep the session; 401 opens the global session-expired dialog in `app.vue`; 403/`error_code != 0` logs out.

`brand.global.ts` has a sessionStorage circuit breaker (`auth_redirect_count`, max 3) to prevent redirect loops, and returns early when `import.meta.test` is set.

**State persistence:** the auth store persists to a host-only **cookie** (so SSR sees it; no `domain` set, so identity is isolated per hostname). The `course` store persists `activeVideoFile` to localStorage; `ui` persists `isSidebarCollapsed` to localStorage; `currentSubject` persists `classId` / `subjectId` to localStorage; `aiConversation` (`app/stores/aiConversation.ts`) persists `subject`, `owner`, `savedAt`, `sessionId` and `messages` to localStorage (an assistant message answered by the lesson fallback is stored with `lessonFallback: true`, and the store keeps that flag only when it is exactly `true`) and keeps one conversation (subject = first 21 characters of the video code). A record is used only for the same subject and the same student (`owner` = studentpid, trimmed and upper-cased) within 24 hours of `savedAt`; it is cleared when another student reads it or after it expires. Only the most recently mounted AI panel may write (`claimWriter` / `isWriter`, a non-persisted token), so a late reply from a closed panel cannot overwrite a newer conversation. The `speed` store persists `lastSpeedMbps` and `hasAutoTested` through the pinia-persistedstate Nuxt plugin's default storage, which is a cookie (it sets no `storage` option). `logout()` also clears course/favorite caches, the speed store, the redirect counter, the current class/subject (`currentSubject`), and the AI conversation (`aiConversation`) — keep that in sync when adding new cached user data.

## Architecture: API layer

- **`useBackendApi()`** (`app/composables/useBackendApi.ts`) — the axios client used for almost all data calls. Base URL is `https://<apiDomainPrefix>.aivod.com.tw/backend/api`, with Bearer token and a 401 → `triggerSessionExpired` interceptor.
- **`useApiRoute()`** computes `apiDomainPrefix`: POC and main entry sites use their own prefix; shard sites use `apiDomains[brand][apiEnvironment]` from `app/app.config.ts`, appending the site number only in `production`. Switching `apiEnvironment` to `'test'` points shard sites at superpoc/easypoc.
- `useApi()` (base `/api`) targets the local Nitro server. The only server routes are `server/api/server-ip.get.ts` and `server/api/speedtest.get.ts` (rate-limited redirect to Cloudflare's speed test).
- `server/plugins/error-handler.ts` registers async no-op Nitro hooks on purpose — it works around a hookable/Nitro crash (`.catch` on undefined). Don't remove it; `hookable` is also pinned via `overrides` and inlined in `nitro.externals`.

## Client-side caches

`app/composables/use*Cache.ts` (course, favorite, progress, announcement, notification) cache API data in localStorage, LZ-compressed via `app/utils/compression.ts`. They use module-level refs/promises so concurrent callers share one in-flight request (same pattern as `courseStore.fetchCourses`). `app.vue` shows a fullscreen overlay while course/favorite caches sync.

## Pages

`/login`, `/myCourses` (course list), `/courses/[classId]/[id]` (player, described below). The student area is split into six pages, each with `middleware: 'auth'`; each wraps one tab component from `app/components/student-area/` in `components/ui/StudentAreaPage.vue` (title, sync mask, content card; it runs `useStudentAreaSync`):

- `/watch-history` → `WatchHistoryTab`
- `/favorites` → `SavedCoursesTab`
- `/ai-history` → `AiHistoryTab`
- `/quiz-history` → `QuizHistoryTab`
- `/my-notes` → `MyNotesTab`
- `/learning-report` → `DiagnosisTab`

`StudentAreaPage.vue` also hides each tab component's own `.tab-title` and `.tab-description` with a `:deep` rule, because `PageHero` supplies the heading. When the tabs are next edited, remove those headings from the tab components and remove that rule (`DiagnosisTab` no longer has them).

`DiagnosisTab` is the learning report. It has a summary card (student name, class, course counts, and a print card that calls `window.print()`) and three tabs, 診斷分析, 學習診斷 and 差距分析, switched with `v-show`. The radar chart is created while its tab is hidden, so it is resized the first time the tab is shown. When printing, report cards may break across pages, but a single insight card, a table row and the radar chart do not. The cards are `display: block` in print: when Chromium splits a flex-column card across pages it can drop content that must not break (the 即將推出 block disappeared from the PDF). On `beforeprint` the radar chart is resized to a fixed print size (`RADAR_PRINT_WIDTH` × `RADAR_PRINT_HEIGHT`; the print CSS scales it down if the column is narrower), and on `afterprint` it goes back to its container size. A plain `resize()` on `beforeprint` would do nothing, because the page still has its screen layout at that point. The `@media print` block in `app/layouts/default.vue` hides the rail, top bar and footer when printing.

Legacy URLs are redirect-only pages with no content. `/student-area?tab=…` redirects to the matching page via `studentAreaRedirect` (`app/utils/legacyRoutes.ts`). `/announcements`, `/notifications` and `/notifications/:id` redirect to `/myCourses?dialog=…[&dialogId=…]` via `dialogRedirect`; announcements and notifications are dialogs, not pages (see the app shell section). A new page needs `middleware: 'auth'`, and an entry in `NAV_ITEMS` if it should appear in the sidebar. `/myCourses`, `/quiz-history` and `/my-notes` are not in `NAV_ITEMS`, but the pages still exist and the legacy URLs still lead to them. `/quiz-history` and `/my-notes` set their titles as fixed strings; the other student-area pages take theirs from `navLabel()`.

The player page (`app/pages/courses/[classId]/[id].vue`) has two columns: the left one takes the remaining width and the right one is 300px (48px when collapsed). Below 1024px it is a single column, and theatre mode leaves only the video. From 1024px up, outside theatre mode, the video frame fills the left column's width and is as tall as the viewport allows, so the button row ends 0.5rem above the bottom of the viewport, level with the side panel; when the column is narrower than that height the frame is at most square. The video is letterboxed inside the frame (the rules are in the `min-width: 1024px` blocks of `PlayerToolArea.vue` and `[id].vue`). The page padding (0.5rem), the gap under the video (0.5rem) and the button row height (2.5rem) appear in the height formulas of `PlayerToolArea.vue` and in the side panel height in `PlayerSidePanel.vue`; change them together (`tests/unit/styles/playerDesktopFill.test.ts` checks them). Below 1024px and in theatre mode the frame is 16:9. The left column is `PlayerToolArea.vue`: the video (passed in a slot), the 重點摘要, 隨堂測驗 and 電子筆記 buttons, and a tool panel that shows `CourseOutline`, `QuizPlayer` or `NoteTaker`. From 1024px up the tool panel shares the video's grid cell and covers the video with `z-index: 20` while the video keeps playing; below 1024px it opens under the buttons. The right column is `PlayerSidePanel.vue`: a ☰ button that collapses it (hidden below 1024px) and the 課堂, 字幕 and 教材 tabs (`CourseStructure`, `SubtitleHelper`, `CourseDescription`). While the AI assistant is open, `AiAssistantPanel.vue` replaces the tabs. Questions go to `POST /qa/askSubject` with `{ subject, question, SessionId }` (Laravel forwards it to the subject Q&A service); the conversation and SessionId are kept per subject, restored from `aiConversation` on mount, so a lesson change within the same subject keeps them, while another subject or 「新對話」 starts over. When the answer is non-empty and either contains 「找不到相關資料」 or comes with no `segments` (missing, not an array or empty), the panel asks `POST /ai-talk/ask` (`{ video_name, course_seq, question, session_id }`) about the current lesson; a usable answer (error_code 0, non-empty, without 「找不到相關資料」) is shown, if the student is still on that lesson, without 出處 under the note 「本科目找不到相關資料，以下依本堂課內容回答」, and otherwise the original answer stays. That lesson `session_id` is kept in memory only, for the lesson it came from, and is cleared with the SessionId on 「新對話」 or a subject change. The 歷史問答 view reads `/ai-talk/history` with `source: 1` and `course_seq: 0` for the subject code, where askSubject questions are logged; fallback questions are logged by `/ai-talk/ask` as source 0 under the lesson's `video_name`, so they do not appear in that view. Each answer lists as 出處 only the `segments` its text cites as 「第N堂」 plus a time (`filterCitedSources` in `app/utils/aiCitations.ts`; a 第N堂 with no time cites the whole lesson, no citation shows no 出處); clicking one emits `play-source`, which `PlayerSidePanel.vue` forwards to `handlePlaySource` on the page: the current lesson seeks in place, another lesson asks for confirmation (a PrimeVue ConfirmDialog with group `ai-source`) and then switches and seeks, and clicks are ignored with a toast while a lesson switch or video load is in progress. From 1024px up the side panel is sticky at `top: 0.5rem` with a fixed height and scrolls inside. Each tool, the 字幕 and 教材 tabs and the AI panel mount the first time they are shown and are kept with `v-show` afterwards, so a note draft or an AI conversation survives closing the panel.

The watermark in `BaseVideoPlayer.vue` is positioned as a percentage of the player, and its random position and its clamp are limited to the video picture (`app/utils/videoPicture.ts`), so it never sits in the black bars. On an axis where the watermark does not fit inside the picture, the whole player is used instead. Each clamp starts a 1s CSS transition, so for 1.5s afterwards `runWatermarkTick` ignores only the `out-of-bounds` result of `inspectWatermark`; every other tamper check, and the MutationObserver, keep running. If clamps keep happening for more than 10s in a row (`WATERMARK_CLAMP_BURST_MAX_MS`), `out-of-bounds` is checked again, so resizing the player over and over cannot switch the check off. Keep both limits when changing the clamp.

Components are grouped by page in `app/components/<area>/`. Branding (title, favicon) comes from `app.config.ts` `brands` via `authStore.websiteProperties`.

## App shell

`app/layouts/default.vue` renders the sidebar rail, top bar, the page slot and the footer, plus a PrimeVue `Drawer` and the two dialogs. Shell components live in `app/components/shell/`:

- `AppSidebar.vue` — renders `NAV_ITEMS` from `app/constants/navigation.ts`, the single source for navigation. The 觀看課程 item links to the current subject's player path and falls back to `/myCourses`. Its head shows the user greeting from `formatGreeting` (`app/utils/greeting.ts`), falling back to 「功能選單」, and the drawer header in the layout uses the same text.
- `AppTopbar.vue` — menu button, brand, `SubjectSwitcher.vue`, the AI助教 button (player routes only; it calls `uiStore.toggleAiPanel()`), speed test, notification and announcement buttons and logout.
- `AnnouncementsDialog.vue` and `NotificationsDialog.vue` — opened from the top bar.

`useUiStore` (`app/stores/ui.ts`) holds `isSidebarCollapsed` (persisted to localStorage), `isMobileNavOpen`, the player's AI panel state `isAiPanelOpen` with `openAiPanel()`, `closeAiPanel()` and `toggleAiPanel()`, and dialog state: `activeDialog`, `dialogTargetId`, with `openDialog()` and `closeDialog()`. `isAiPanelOpen` is not persisted. The player page closes the AI panel when it unmounts and when theatre mode starts; opening the panel during theatre mode leaves theatre mode, and opening it while the side panel is collapsed expands the side panel. `useDialogQuery()` is called once in the layout and opens the dialog named in the URL (`?dialog=`), then clears those query params. On compact screens (`COMPACT_SHELL_QUERY` in `app/constants/breakpoints.ts`: ≤768px, or a touch device with a short viewport such as a phone in landscape) and in theatre mode (the `theater-mode` state set by the player page), the rail is hidden and navigation moves to the drawer, which the top-bar menu button opens. CSS media queries cannot import that constant, so `app/layouts/default.vue` and `AppTopbar.vue` repeat the query string literally; change all three together (`tests/unit/styles/compactShell.test.ts` checks them). `plugins/current-subject.client.ts` records the class and subject on every successful navigation to a `/courses/…` route into `useCurrentSubjectStore` (`app/stores/currentSubject.ts`). The top-bar subject switcher and the sidebar's 觀看課程 link read that store. Switching subject navigates to the player route and does not write the store directly, except on the pages in `SUBJECT_SWITCH_STAY_ROUTES` (`app/composables/useSubjectSwitcher.ts`, currently `/watch-history`, `/favorites` and `/learning-report`), where it calls `setCurrent` and stays on the page. `WatchHistoryTab` and `SavedCoursesTab` list only the current class and subject's records once a subject is chosen, and reload when it changes. Picking a class in the top-bar class menu goes straight to that class's first subject that has not expired (navigating to the player, or calling `setCurrent` on the `SUBJECT_SWITCH_STAY_ROUTES` pages). Classes whose subjects have all expired, or that have none, are disabled, and picking the current class does nothing. The store also holds `selectedClassId`, the class picked in the top-bar class menu (set with `selectClass()`, and by `setCurrent()` and `clear()`); the menu itself does not call `selectClass()`, so it follows the pick once that navigation or `setCurrent()` updates the store. It is not persisted. `DiagnosisTab` has no class buttons of its own: it reports on `selectedClassId`, so it follows the top bar even before a subject is picked, or on the first class when none is chosen.

Layout rules that matter for future edits:

- The player's simulated fullscreen is `position: fixed; z-index: 9999`. No ancestor of the layout's `<slot />` (`.app-shell`, `.shell-column`, `.layout-main`) may create a stacking context or containing block: no `z-index` or `isolation` other than `auto` (a flex or grid item forms a stacking context from `z-index` alone, without `position`), no `position: sticky` or `fixed`, and none of `transform`, `filter`, `contain`, `overflow`, `opacity` or the other properties in `FORBIDDEN_PROPS` of `tests/unit/styles/playerStacking.test.ts`. Those layers use flex only.
- The same holds inside the player page. The fixed layer is `.video-player-wrapper` itself (its `.fake-fullscreen-mode` rule). Its ancestors are the two nested `.player-page` elements, `.player-layout`, `.player-tool-area` (the root of `PlayerToolArea.vue`, which the page also gives the `player-main` class) and `.tool-stage` (the video's grid cell), and the same restrictions apply to them. `tests/unit/styles/playerStacking.test.ts` checks these layers, the three layout layers above and the player-route top bar rule below. The wrapper has `isolation: isolate`, which keeps the player's overlays (subtitles, watermark, settings menu, subtitle report dialog; z-index 999–1100) inside it, so the tool panel (`z-index: 20`, a sibling of `.tool-stage` rather than an ancestor) can cover the video. `isolation` does not create a containing block for `position: fixed`, so fake fullscreen still covers the viewport.
- Shell layers stay below 9999: rail z-index 90, top bar 100 (`auto` on player routes, see the next rule), PrimeVue overlays 1001 and up.
- On `/courses/` routes (`is-player-route`) the top bar is `position: static; z-index: auto`: it scrolls away with the page instead of overlapping the player, and the side panel's sticky `top: 0.5rem` assumes this. Keep `z-index: auto`. The top bar is a flex item of `.shell-column`, and a flex item whose `z-index` is not `auto` forms a stacking context even when static; because `.video-player-wrapper` is isolated, the whole player sits at level 0, so such a top bar covered the player's settings menu on mobile.
- While `uiStore.activeDialog` is set, the layout registers a document-level keydown listener that stops every key except Escape from reaching the player's window-level shortcut handler; keep that guard when changing dialogs.
- State restored from localStorage (sidebar collapsed, current subject) is only used after mount. The server cannot see localStorage, so anything in a server-rendered template that depends on these values must wait until the component has mounted (see the mounted flag in `AppSidebar.vue`); otherwise the first client render will not match the server HTML.
- Page content renders inside `.layout-main` (max-width 1400px; full width, the `fluid-width` class, on player routes and in theatre mode). In-page overlays and masks stay below z-index 90, the rail's level (the existing sync mask uses 10, the player's tool panel 20).
- The top bar is sticky on every non-player route, so sticky elements inside a page must offset by `var(--header-h)`.
- On the player page, the tools, the 字幕 and 教材 tabs and the AI panel mount the first time they are shown and then stay mounted with `v-show` (see Pages). Do not replace that `v-show` with `v-if`, or note drafts and AI conversations are lost when a panel closes.
- The global zoom guard is `app/utils/zoomPrevention.ts`; do not add a touchend time-gap double-tap guard, because cancelling touchend also suppresses the following mousedown and click, which swallowed taps on PrimeVue Select options (`touch-action: manipulation` already prevents double-tap zoom).

**Adding a dialog:** extend `AppDialog` and `APP_DIALOGS` in `app/stores/ui.ts`, and add a top-bar button in `AppTopbar.vue` if it should be reachable from there. Mount the component in `app/layouts/default.vue` inside the existing `<ClientOnly>`, as a sibling of the `Drawer`, never around `<slot />`. Drive its visibility from `uiStore.activeDialog`, not from the route: the URL query can be removed while the dialog stays open (see `AnnouncementsDialog.vue`). Load data on the closed-to-open transition, and discard stale responses with sequence counters as `AnnouncementsDialog.vue` does. Do not set `baseZIndex` or a z-index on the dialog. The layout's document-level keydown guard already protects the player's shortcuts, so do not add a keydown handler of your own.

## Styling

- Colours, radii, shadows and the font stack are CSS variables in `app/assets/styles/tokens.scss`. The header comment maps old hex values to tokens by purpose. Components use `var(--c-*)`, `var(--r-*)` and `var(--sh-*)`.
- Do not add hard-coded hex outside the token and theme files. The sanctioned exceptions: `app/components/player/BaseVideoPlayer.vue` keeps its colours other than the accent (the subtitle colour options and their backgrounds, the watermark, the dark layers over the video such as the settings menu, and the subtitle report dialog), because spec 2 replaced only its orange accent (with `--c-accent-vivid` and `rgba(var(--c-accent-rgb), a)`); the player page `app/pages/courses/[classId]/[id].vue` keeps `#000` as the video background; and colours needed in JS (charts) are read from the CSS variables with `getComputedStyle` after mount, with `app/components/student-area/DiagnosisTab.vue` keeping hex values only as the fallback arguments of that lookup.
- Translucent colours use `rgba(var(--c-*-rgb), a)`, for example `rgba(var(--c-highlight-rgb), 0.12)`. Neutral masks and shadows may keep literal black or white `rgba()`, such as the player's loading masks, because there is no surface or black `-rgb` token.
- `--c-highlight` is a marker colour for in-progress, unread and current items. It is not a text colour; use `--c-highlight-dark` for text.
- The PrimeVue theme is `app/theme/preset.ts` (Aura base, deep-blue primary scale). Avoid PrimeVue `severity="warn"` on buttons, badges and tags: the preset leaves it as Aura's orange. Ordinary action buttons take no `severity` (the default is the deep-blue primary); neutral badges and tags use `severity="secondary"`.
- Tailwind colour names are defined in `tailwind.config.ts`: `brand` (DEFAULT, mid, light, xl), `accent` (DEFAULT, vivid, dark, light, xl), `hl` (DEFAULT, light), `ai` (DEFAULT, light), `surface` (DEFAULT, bg, deep), `line` (DEFAULT, light) and `ink` (DEFAULT, 2, muted). They resolve to CSS variables, so opacity modifiers such as `bg-brand/10` produce no styles; use `rgba(var(--c-*-rgb), a)` in `<style>` instead. Use `brand`, not PrimeVue's `primary`, for the deep-blue colour.

## Rendering untrusted HTML

AI answers render Markdown with `renderSafeMarkdown` from `app/utils/safeMarkdown.ts`. This covers the live, restored and 歷史問答 views in `app/components/player/AiAssistantPanel.vue`, the history page in `app/components/student-area/AiHistoryTab.vue`, and the 重點摘要 outline in `app/components/player/CourseOutline.vue`. The function uses its own `Marked` instance (`breaks`, `gfm`) and a private DOMPurify instance, so it does not change the global `marked` or the default DOMPurify.

The sanitiser removes scripts and event handlers, images and other media (remote loads could leak data), form controls (so GFM task-list checkboxes are not shown), `class` (except `language-*` on `<code>`), `id`, `name`, `style` and `data-*`, and every link URL except `https:`, `http:`, `mailto:` and `#`. Links open in a new tab with `rel="noopener noreferrer"`.

Without a DOM (SSR) it returns escaped plain text, which differs from the client HTML, so these views must render on the client only. New `v-html` that shows AI or other untrusted Markdown should use `renderSafeMarkdown`.

Still unsanitised `v-html` (follow-ups): announcements (`app/components/shell/AnnouncementsDialog.vue`, `app/components/myCourses/ClassList.vue`), subtitles (`app/components/player/SubtitleHelper.vue`, `app/components/player/BaseVideoPlayer.vue`), and the login consent text (`app/pages/login.vue`, which still uses the global `marked`).

Tests: happy-dom (the default test DOM) breaks DOMPurify, because `sanitize` returns the dirty HTML. For that reason `tests/unit/utils/safeMarkdown.test.ts` runs under `// @vitest-environment jsdom` (jsdom is a devDependency). Component tests mock the util and check the wiring in `tests/unit/components/AiAnswerSanitizeWiring.test.ts`.

## Migration status

The new UI migration is specified in `docs/superpowers/specs/2026-10-13-new-ui-migration-design.md` and planned in `docs/superpowers/plans/2026-10-13-new-ui-migration.md`. Spec 1 (tokens, shell, student-area pages, dialogs) is implemented. Spec 2 (player relayout and colour migration) is specified in `docs/superpowers/specs/2026-10-14-player-relayout-design.md`, planned in `docs/superpowers/plans/2026-10-14-player-relayout.md`, and implemented.

## Repository notes

`.gitignore` ignores only a root-level `ui/` folder (rule `/ui/`, under the `# Template` comment), so `app/components/ui/` is tracked and linted normally. A bare directory name in `.gitignore` matches at any depth, and ESLint honours `.gitignore`, so anchor such rules with a leading slash.
