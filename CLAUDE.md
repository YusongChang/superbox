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

**State persistence:** the auth store persists to a host-only **cookie** (so SSR sees it; no `domain` set, so identity is isolated per hostname). `course` and `speed` stores persist to localStorage. `logout()` also clears course/favorite caches, the speed store, and the redirect counter — keep that in sync when adding new cached user data.

## Architecture: API layer

- **`useBackendApi()`** (`app/composables/useBackendApi.ts`) — the axios client used for almost all data calls. Base URL is `https://<apiDomainPrefix>.aivod.com.tw/backend/api`, with Bearer token and a 401 → `triggerSessionExpired` interceptor.
- **`useApiRoute()`** computes `apiDomainPrefix`: POC and main entry sites use their own prefix; shard sites use `apiDomains[brand][apiEnvironment]` from `app/app.config.ts`, appending the site number only in `production`. Switching `apiEnvironment` to `'test'` points shard sites at superpoc/easypoc.
- `useApi()` (base `/api`) targets the local Nitro server. The only server routes are `server/api/server-ip.get.ts` and `server/api/speedtest.get.ts` (rate-limited redirect to Cloudflare's speed test).
- `server/plugins/error-handler.ts` registers async no-op Nitro hooks on purpose — it works around a hookable/Nitro crash (`.catch` on undefined). Don't remove it; `hookable` is also pinned via `overrides` and inlined in `nitro.externals`.

## Client-side caches

`app/composables/use*Cache.ts` (course, favorite, progress, announcement, notification) cache API data in localStorage, LZ-compressed via `app/utils/compression.ts`. They use module-level refs/promises so concurrent callers share one in-flight request (same pattern as `courseStore.fetchCourses`). `app.vue` shows a fullscreen overlay while course/favorite caches sync.

## Pages

`/login`, `/myCourses` (course list), `/courses/[classId]/[id]` (player: video, outline, notes, quizzes, subtitles, AI assistant), `/student-area` (history/notes/quiz/diagnosis tabs), `/announcements`, `/notifications`. Components are grouped by page in `app/components/<area>/`. Branding (title, favicon) comes from `app.config.ts` `brands` via `authStore.websiteProperties`.
