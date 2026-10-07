# Repository Guidelines

## Project Structure & Module Organization

This branch is the entry-site login application, built with Nuxt 4, Vue 3, TypeScript, PrimeVue 4, Tailwind, and Pinia. Source lives under `app/`: `pages/` defines routes, `components/login/` contains login UI, `stores/` manages state, and `composables/` wraps API access. Shared styles are in `app/assets/styles/`; static images and favicons are in `public/`. Nitro middleware, API handlers, and plugins live in `server/`. Tests mirror application areas under `tests/unit/`. See `CLAUDE.md` for detailed architecture.

## Build, Test, and Development Commands

Use pnpm and retain `pnpm-lock.yaml`; older README instructions mention npm.

- `pnpm install`: install dependencies and prepare Nuxt-generated files.
- `pnpm dev`: start the development server on port 3000.
- `pnpm build`: generate the production application in `.output/`.
- `pnpm test`: run all Vitest tests.
- `pnpm vitest run tests/unit/components/LoginCarousel.test.ts`: run one test file.
- `pnpm lint`: run the Nuxt ESLint configuration.

If pnpm is unavailable on PATH, use `corepack pnpm`.

## Coding Style & Naming Conventions

Follow `.prettierrc`: two-space indentation, single quotes, no semicolons, trailing commas, and a 100-character print width. Keep changes consistent with surrounding code. Use PascalCase component filenames, `use`-prefixed composables, and descriptive camelCase identifiers. Keep UI text and code comments in Traditional Chinese. Prefer Vue Composition API and typed `<script setup lang="ts">` components.

## Testing Guidelines

Tests use Vitest, Nuxt Test Utils, Vue Test Utils, and happy-dom. Name files `*.test.ts` and mock backend calls instead of relying on live services. No numeric coverage threshold is configured. Add focused regression tests for behavioral changes; verify layout changes in desktop and mobile browsers. Run relevant tests before submitting and the full suite before deployment. Verify server host routing against a built application because unit tests do not exercise the middleware end to end.

## Commit & Pull Request Guidelines

Use the history's conventional prefixes: `fix:`, `feat:`, and `chore:`. Keep commits focused. PR descriptions should explain the problem, resulting behavior, validation, and relevant issue links. Include screenshots for visual changes. Exclude generated builds, credentials, and temporary deployment artifacts.

## Deployment & Configuration

Deploy this branch only to entry hosts (`superbox`, `easylearn`, `superpoc`, `easypoc`), never shard hosts. Confirm the actual remote directory and PM2 configuration before deployment. Preserve forwarded Host headers and verify shard requests return HTTP 503. Bump `app/app.config.ts` version for releases and retain a rollback backup.
