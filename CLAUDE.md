# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Student-facing video course platform (看課系統) for two brands: **超級函授 (superbox)** and **金榜函授 (easylearn)**. Nuxt 4 (source under `app/`), Vue 3, PrimeVue 4 (Aura theme) + Tailwind, Pinia with `pinia-plugin-persistedstate`, Vitest. UI text and code comments are in Traditional Chinese — keep that convention.

## This branch: entry-site login only (feat/login-only)

This branch is deployed **only on entry hostnames** (`superbox`, `easylearn`, `superpoc`, `easypoc` under `aivod.com.tw`). After login, users are redirected to a shard hostname (`superbox1`–`10` / `easylearn1`–`10`, site 7 does not exist) served by separate code. **This build must not be deployed on hosts that serve shard hostnames.** As a safety net a Nitro server middleware (`server/middleware/shard-guard.ts`) answers HTTP 503 on any shard-pattern hostname for every page and `/api/*` route (static files in `public/` and `/_nuxt/` assets are still served), before any rendering, so a misdeploy is loud instead of silently dropping the `?token=...&user=...` hand-off; do not use a static file as the probe. The `version` in `app/app.config.ts` and the PM2 app name/cwd/port are identical to the full build, so `curl 127.0.0.1:3000/login` alone cannot tell them apart; test with a shard Host header instead: `curl -s -o /dev/null -w '%{http_code}\n' -H 'Host: superbox3.aivod.com.tw' -H 'Accept: text/html' http://127.0.0.1:3000/login` → `503` on this build (the full build answers 302). The guard works only if the reverse proxy (Nginx/openresty) forwards the original `Host` header to the app. In local dev, after a successful login the browser lands on (e.g.) `superbox3.localhost:3000` and gets the plain 503 page — expected, not a bug.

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

Tests run in the `nuxt` vitest environment (happy-dom) via `@nuxt/test-utils`, so auto-imports work in tests. Components that call the backend are tested by `vi.mock('~/composables/useBackendApi', ...)`; the auth store is tested with `vi.mock('axios')`. Tests on this branch: `tests/unit/login.test.ts`, `tests/unit/stores/auth.test.ts`, `tests/unit/components/{LoginCarousel,LoginFooter,ErrorPage}.test.ts`, `tests/unit/composables/useApiRoute.test.ts`, `tests/unit/utils/{apiPolicy,hostRole}.test.ts`. Neither `brand.global.ts` (early return under `import.meta.test`) nor the server middleware is unit-tested; they are verified against a built server by sending requests with different `Host` headers.

Production runs `.output/server/index.mjs` under PM2 in cluster mode (`ecosystem.config.cjs`, cwd `/var/www/frontend/web`, 127.0.0.1:3000 behind Nginx). Bump `version` in `app/app.config.ts` on release.

Prettier: no semicolons, single quotes, trailing commas, width 100.

## Architecture: entry-site routing and login

This build serves only the entry hostnames. The app is deployed on several hostnames under `aivod.com.tw`:

| Hostname prefix | Role | Served by this build |
|---|---|---|
| `superbox` / `easylearn` | **Main entry site** — only `/login` allowed | Yes |
| `superpoc` / `easypoc` | **POC entry site** — only `/login` allowed | Yes |
| `superbox1`–`10` / `easylearn1`–`10` | **Shard sites** (site 7 does not exist) | Answers HTTP 503 from `server/middleware/shard-guard.ts`; shards are served by separate code |
| `localhost` / `127.0.0.1` | Local dev — only `/login` allowed | Yes |

In dev, `<prefix>.localhost:3000` (e.g. `superbox.localhost`) emulates each domain.

**Server middleware** (`server/middleware/shard-guard.ts` with `server/utils/hostRole.ts`): answers HTTP 503 directly on any hostname matching the shard pattern (`superbox1`–`10` / `easylearn1`–`10` on any domain), for every page route and `/api/*` route including `/login`, without rendering or logging (static files in `public/` and `/_nuxt/` assets are still served — Nitro serves them before user middleware). This is a denylist, not an allowlist: any other hostname (entry, POC, `localhost`, raw IP, unrecognized) passes through to the app. It runs before any page rendering or API route handling. The guard is in a server middleware rather than the route middleware to avoid logging the URL with sensitive query parameters.

**Global middleware** (`app/middleware/brand.global.ts`, returns early when `import.meta.test`):
1. Derives the brand from the hostname prefix (`superpoc` → superbox, `easypoc` → easylearn) and stores it in the auth store if not already set.
2. Captures `?ch=N` into `forcedSiteId` while unauthenticated if the numeric range check passes (`1 <= N <= 10`, `N != 7`); note that the check accepts non-integer values like `3.5` — a known pre-existing gap.
3. Redirects every path other than `/login` to `/login`.

The only shard-related logic is the 503 server middleware; there are no shard access rules, no URL token login, no redirect circuit breaker, and no `auth` route middleware.

**Login flow** (`app/components/login/LoginContent.vue`, `app/stores/auth.ts`):
1. User submits the form on the entry site → `POST /login` via `useBackendApi()`.
2. `performSiteRedirect` picks a shard: `assign-site` API on `cms89.aivod.com.tw:4431` → fallback by server IP suffix (`/api/server-ip`: `.80` → sites 1–3, `.90` → 4–6, else random excluding 7). A `?ch=N` on the entry site forces a shard.
3. The local auth state is cleared and the browser is sent to `https://<brand><siteId>.aivod.com.tw?token=...&user=<base64(encodeURIComponent(JSON))>`. What happens after that is outside this codebase.

**Auth store** (`app/stores/auth.ts`): persists to a host-only cookie (no `domain`, so identity is isolated per hostname; `isSessionExpired` / `sessionExpireMessage` are omitted from persistence). No longer has `loginWithToken` or `verifyToken`, and there is no heartbeat. `logout()` resets `user`, `token`, `website` (unless `keepWebsite`), and `assignedSiteId`. The login page calls `logout(true)` on mount to start clean.

**Session-expired dialog**: `app/app.vue` still renders the global session-expired dialog and the "登出中..." overlay. Only trigger: the 401 interceptor in `useBackendApi()` → `authStore.triggerSessionExpired()`. "重新登入" runs `handleTokenExpired()`, which returns to the brand's entry `/login`.

## Architecture: API layer

- **`useBackendApi()`** (`app/composables/useBackendApi.ts`) — the axios client for data calls. Base URL is `https://<apiDomainPrefix>.aivod.com.tw/backend/api`, with Bearer token and a 401 → `triggerSessionExpired` interceptor.
- **`useApiRoute()`** computes `apiDomainPrefix`: on entry and POC hostnames, the hostname prefix is used directly. On `localhost` / `127.0.0.1` or unrecognized hostnames, `apiDomains[brand][apiEnvironment]` from `app/app.config.ts` selects the API prefix (for local dev and edge cases). This branch is live and must not be deleted as dead code.
- `useApi()` no longer exists.
- Server side: `server/api/server-ip.get.ts` (used by `LoginFooter` and by the IP-suffix fallback in `getRandomSiteIdByIp`), `server/middleware/shard-guard.ts` with `server/utils/hostRole.ts`, and `server/plugins/error-handler.ts` (registers async no-op Nitro hooks on purpose — it works around a hookable/Nitro crash; don't remove it; `hookable` is also pinned via `overrides` and inlined in `nitro.externals`).

## Pages

`/login` (login page with `LoginNavbar`, `LoginCarousel` which loads advertisements from the backend, `LoginFooter`, login dialog, and consent form whose check is currently bypassed by `tempDirect()` in `LoginContent.vue`) and `/` (spinner redirected to `/login` by middleware). `app/error.vue` is the global error page. No layouts.

## Removed on this branch — do not look for them

The `course` and `speed` stores, all `use*Cache` composables and `app/utils/compression.ts`, `useSpeedTest`, `useSubtitles`, `useWatermarkGuard`, the player / myCourses / student-area / shared components, `plugins/auth-heartbeat.client.ts`, `middleware/auth.ts`, `layouts/default.vue`, `server/api/speedtest.get.ts`. Package.json dependencies were deliberately left untouched (video.js, lz-string, chart.js etc. are still listed but unused).
