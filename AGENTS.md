# Agent Rules

## Stack

Nuxt 4.6.1; Vue 3.5.44; Tailwind CSS 4.3.3; Pinia 4.0.3 with `@pinia/nuxt` 1.0.2; `vue-i18n` 11.5.3 (no `@nuxtjs/i18n`); Vitest 5.0.4 with PGlite for database tests; Playwright 1.64.0; Better Auth 1.7.7; Node.js 24; npm (`package-lock.json`); single-package repository with no workspace or Turborepo. `@nuxt/ui`, VueUse, and Vue Test Utils are not installed.

## Project overview

Zeno Studio is a mobile-first photo-workflow app for creating studio albums, collecting customer selections and retouching notes, reviewing results, and sharing delivery links. The frontend is Nuxt 4/Vue; server routes and domain operations run through Nitro; PostgreSQL is hosted on Neon with tenant isolation/RLS; studio authentication uses Better Auth; deployments use Vercel.

Read `README.md`, `docs/photo-workflow-platform-v1-spec.md`, and `docs/implementation-progress.md` when a task depends on product scope, current feature status, or deployment/database setup. Keep unimplemented product requirements distinct from working behavior.

## Repository map

### Current structure

- `app/pages/`: file-based Nuxt routes: `/` (homepage), `/create` (quick create), `/album/[albumId]` (customer gallery), `/guest/albums/[albumId]` (quick-create admin, with `/results` and `/filter`), `/studio/**` (studio workspace, `albums/[albumId]` with `/results` and `/filter`, members, invite, reset-password, analytics), `/admin/analytics`, `/tools/file-filter`. Pages orchestrate route data/actions and compose components; some still render much of their markup directly.
- `app/content/ContentPage.vue`: the one screen behind every feature page, guide and the guide list, with parts in `app/components/content/`.
- `app/components/`: `ui/` (accessible primitives such as `Button`, `Field`, `Input`, `Modal`, `Menu`, `Tabs`, `Notice`, `Skeleton`), `album/` (gallery, selection island, download sheet, results), `studio/` (album table/cards, dialogs, share actions, auth form), `analytics/`, `home/`, plus site-wide `SiteHeader`/`SiteFooter`/`BrandLogo`.
- `app/composables/`: reusable client behavior (paged photos, gallery layout, album download, original cache, local photo filter, site URL).
- `app/stores/studio.ts`: the only Pinia store; studio session, studio list, selected studio, and role-derived permissions.
- `app/lib/`: client-side helpers and integrations (Better Auth client, analytics model/events/session, Drive image URLs, gallery layout, homepage demo data, studio album helpers).
- `app/components/local-filter/`: shared file-filter UI (Panel, SourceStep, Destination, PreviewList, ActionBar) used by the album filter pages and `/tools/file-filter`.
- `app/services/local-filter/`: browser-only RAW/JPEG directory scanning, copying, and report export via the File System Access API, plus the remembered source-folder store (IndexedDB).
- `app/plugins/analytics.client.ts`: GA4 client integration.
- `app/assets/css/main.css`: Tailwind CSS v4 import and the `@theme` design tokens (`brand`, `canvas`, `ink`, `tint`, `line`, `muted`, `danger`, `heart`, `warn`, `night`, `gold`, homepage animations).
- `server/api/`: Nuxt file-based HTTP handlers grouped by `studio`, `album` (customer token), `guest` (quick-create admin link), `admin`, and `auth` (Better Auth catch-all).
- `server/`: domain modules (`albums/`, `studios/`, `downloads/`, `analytics/`, `photo-sources/`, `security/`), database context/pool (`db/`), route helpers (`utils/`), and generated routes (`routes/`: robots, sitemap, llms.txt).
- `shared/domain/`: pure domain rules shared across runtime boundaries.
- `db/migrations/`: numbered SQL migrations (schema, roles, RLS) applied by `db/migrate.ts`.
- `functions/expire/` and `neon.ts`: Neon Function and schedule for album expiry.
- `tests/domain/`, `tests/db/`, `tests/api/`, `tests/drive/`, `tests/e2e/`, `tests/live/`: domain, database/RLS (PGlite), HTTP handler, Drive adapter, browser, and opt-in live integration checks.
- `.agents/`: the only source for reusable project instructions, prompts, and skills.

### Architecture notes

- **Three access modes.** Studio users authenticate with Better Auth sessions (`requireStudioUser`). Customers open `/album/:id?token=...` with a capability token (`requireAlbumAccess`). Quick-create albums are managed through a secret guest-admin link whose fragment token is exchanged for an HTTP-only cookie (`guestManager`). Album management code receives an `AlbumManager` of kind `member` or `guest`. Never treat one mode's credential as another's.
- **RLS context.** `withDatabaseContext` (`server/db/context.ts`) opens a transaction and sets `app.studio_id`, `app.album_id`, `app.user_id`, `app.participant_id`, `app.scope`, etc. with transaction-local `set_config`. RLS policies key off `app.scope` (for example `member`, `customer`, `guest_admin`, `token_lookup`, `bootstrap`); a new access path usually needs a matching scope in both policy SQL and caller.
- **Migrations.** `npm run db:migrate` uses the direct owner URL and checksums applied files, so never edit an applied migration; add a new numbered file. Runtime uses only the pooled URL of a `NOBYPASSRLS` login role.
- **Photos and downloads.** Albums read public Google Drive folders through `server/photo-sources/` with a server-side API key. Original/ZIP downloads stream from Drive through short-lived tickets in `server/downloads/`; Zeno keeps no durable copies.
- **Local file filter.** RAW/JPEG matching and copying run entirely in the browser; RAW files never reach the server. RAW detection accepts any extension except known non-RAW types; unknown extensions are flagged with a warning and skipped when a known RAW exists.
- **Album expiry** runs as a Neon Function scheduled in `neon.ts`, not Vercel Cron; run `npm run neon:build` before `neon config plan/apply`.
- **Analytics.** GA4 events use an allowlisted model (`docs/analytics-event-tracking.md`); studio/admin dashboards read from `server/analytics/`.
- **Env.** Most server modules read `process.env.NUXT_*` directly (DB pool, auth, mail, Drive gate, download tickets), not `useRuntimeConfig`, so the exact variable name matters. `NUXT_DOWNLOAD_TICKET_SECRET` is not declared in `runtimeConfig`; `.env.example` lists it. The expiry function reads `DATABASE_URL`.
- **Drive gate.** `server/utils/drive-gate.ts` checks `NUXT_DRIVE_VERIFIED` and `NUXT_GOOGLE_API_KEY`.
- README, most docs, and UI copy are in Vietnamese.
- **Search pages.** Feature pages and guides are entries of `CONTENT_PAGES` in `shared/content-pages.ts`: the registry makes their routes (`pages:extend`), sitemap and `llms.txt` lines, language links and related cards; a path outside it is a 404. Their text lives in `i18n/content/{en,vi,ja}/<key>.json` with titles and descriptions in `meta.json`, outside the shared dictionaries, and `app/middleware/locale.global.ts` loads it for that page only. To add one: a registry entry, three text files, three `meta.json` entries, one row in `pages` of `app/lib/analytics-model.ts`; then `npx vitest --clearCache`, because Vitest keeps an old list of the text files. `/tools/file-filter` splits its text: title and description in `home.json`, the explanation in `i18n/content/*/file-filter.json`. Screenshots come from `npm run capture:guides`; rerun it after changing a screen they show.
- **Languages.** `NUXT_PUBLIC_LOCALES` (`runtimeConfig.public.locales`) lists the enabled locales, first is the default; unset means `vi`. Rules live in `shared/i18n/`, dictionaries in `i18n/locales/{en,vi,ja}/*.json` (register each group in `i18n/messages.ts`), the runtime in `app/plugins/i18n.ts` and `app/middleware/locale.global.ts`. Only `/`, `/create`, `/tools/file-filter` and the search pages have `/vi` and `/ja` URLs. Translated so far: header, footer, language switch, suggestion, API error sentences, the studio screens (list, album page, sign-in, password reset, invitation, members, both analytics pages) and account emails. Emails (`server/utils/mail.ts`) use the requester's `zeno_lang_studio` cookie or the default locale; their dictionary stays out of page payloads. GA4 page titles in `app/lib/analytics-model.ts` are reported values and are not translated.

### Organization for new work

- Keep `app/pages/` focused on route-level orchestration and screen composition. Keep one-off UI local; extract components when reuse, independent interaction/state, or complexity makes the boundary useful.
- Reuse the existing primitives in `app/components/ui/` before writing new markup for buttons, fields, dialogs, menus, tabs, notices, or skeletons. Put new generic primitives there and reusable product-specific components in `app/components/album/` or `app/components/studio/`.
- Use `app/composables/` for reusable client-side behavior with meaningful state or side effects, not as a default wrapper for every function.
- Use Pinia stores only for state shared across routes or features. Keep local view state in the page/component.
- Keep pure, cross-runtime business rules in `shared/domain/`; keep database and server orchestration in `server/`.

## Conventions

### Vue and UI

- Use Vue 3 Composition API with `<script setup lang="ts">`, typed props/emits, and Nuxt file-based routing.
- For non-trivial UI changes, sketch component responsibilities and data contracts before implementation. Keep primitive APIs small; prefer semantic native HTML before adding abstraction or dependencies.
- Do not hardcode UI text in new code: add keys to all three dictionaries and use `t()`. `tests/domain/i18n-hardcoded.test.ts` rejects Vietnamese in files outside its baseline (the baseline is per file, so it does not catch new text in a listed file).
- Link to `/`, `/create`, `/tools/file-filter` and the search pages with `localePath()` from `useAppLocale()`, and change language only through its `setLocale()`.
- Use props down/events up. Use `v-model` only when two-way state is an intentional component contract.
- Make UI accessible by default: accessible names, keyboard operation, visible focus, correct disabled/busy states, clear validation/errors, and suitable loading/empty/success feedback.
- Design mobile-first for the customer gallery and studio workflows; check narrow and wide layouts, touch targets, long filenames, and overlays.
- Preserve the existing muted background, green brand, typography, rounded surfaces, and spacing. Use the `@theme` tokens in `app/assets/css/main.css` (`bg-canvas`, `text-ink`, `bg-brand`, `border-line`, ...) instead of color literals; add a token only when repeated use or a concrete UI change justifies it.
- Follow the existing Tailwind CSS v4 setup (`@import "tailwindcss"` and `@tailwindcss/vite`). Verify version-specific syntax; do not copy Tailwind v3 instructions blindly.
- Do not split every multi-section page into a fixed number of components solely because a generic skill recommends it. Follow user scope and extract when reuse or complexity improves clarity; do not bulk-refactor unrelated pages.
- Preserve established rendering/data-fetching behavior unless the task requires a change. Prefer `useFetch`/`useAsyncData` for SSR-hydrated route reads and `$fetch` for user-triggered writes; do not mechanically rewrite existing client-mounted flows.

Detailed UI and component instructions: `.agents/instructions/ui.instructions.md`.

### Server and API

- Use Nuxt file-based handlers under `server/api/` with the matching HTTP method suffix. Keep handlers thin: validate, authenticate/authorize, call domain operations, and shape the response.
- Validate route params, query values, and request bodies at the boundary. Use explicit HTTP errors/statuses; do not silently default invalid input, return success-shaped fallbacks, or leak internal errors.
- Reuse established helpers such as `requireStudioUser`, `requireAlbumAccess`, `guestManager`, `studioApi`, `studioIdParam`, `albumIdParam`, and `guestAlbumIdParam` where applicable.
- Use parameterized SQL. Run tenant/participant database work through `withDatabaseContext` with the correct identity and scope in the same transaction as the queries; preserve RLS.
- Keep credentials, tokens, database URLs, and internal SQL/error details out of responses and logs. Do not publicly cache private album data or capability-token responses.
- Keep reusable business operations and transactions in the existing server domain modules rather than duplicating them in route handlers.
- Give every expected error a code (`StudioOperationError` or `apiError`) and add the code with its en, vi and ja copy together; screens show it through `useErrorText()`, never `statusMessage` or `message`.

Detailed server/API instructions: `.agents/instructions/server-api.instructions.md`.

### Errors, tests, and changes

- Surface errors explicitly using repository conventions. Do not broadly catch and hide failures.
- Add or update tests for changed behavior: domain rules in `tests/domain/`, database/RLS behavior in `tests/db/`, handler behavior in `tests/api/`, and browser behavior in `tests/e2e/`.
- Multi-language browser tests live in `tests/e2e-i18n/` (`playwright.i18n.config.ts`, `en,vi,ja`); `tests/e2e/` runs in `vi` only.
- The regular Vitest suite (`tests/**/*.test.ts`) covers domain, database, API, and Drive adapter tests. Database tests run on in-process PGlite and load the SQL files from `db/migrations/` themselves, so a migration a test depends on must be loaded in that test file. Playwright is the E2E runner. No Vue component-test setup is installed; do not imply otherwise or add dependencies without approval.
- Avoid running live Neon checks against production. Use the dedicated test database/branch and review the scripts/docs before any live operation.
- Preserve secrets in environment configuration; never add secrets, real credentials, or private URLs to code, tests, or docs.

## Commands

- Install from the lockfile: `npm ci`
- Development: `npm run dev`
- Build: `npm run build`
- Unit/domain/database tests: `npm test`
- Single test file or test name: `npx vitest run tests/domain/selection.test.ts`, `npx vitest run -t "name fragment"`
- Typecheck: `npm run typecheck`
- Browser E2E: `npm run test:e2e -- --project=chromium` (requires `npx playwright install chromium`); single spec: `npm run test:e2e -- --project=chromium tests/e2e/gallery.spec.ts`. Playwright starts its own dev server on port 43627. Analytics E2E uses `npm run test:e2e:analytics`. Multi-language E2E uses `npm run test:e2e:i18n -- --project=chromium` (also `webkit`); it uses the same port, so run one Playwright command at a time.
- Database migrations: `npm run db:migrate` (direct owner URL from `.env`).
- Live checks (`test:neon`, `test:*-neon`, `test:studio-http`, `test:drive-*`, `measure:*`) hit real Neon/Drive and need test-branch variables from `README.md`; run only when asked.
- Lint: no lint script is defined.
- CI order (`.github/workflows/ci.yml`): `typecheck`, `test`, `build`, Chromium E2E, multi-language E2E (`test:e2e:i18n`) on Chromium and WebKit; live Neon checks run only when test secrets are set.

## Skills

All skills live in the real `.agents/skills/` directory. Use the skill that matches the task; skills supplement rather than override this repository guide, the product spec, or the user's requested scope.

| Task | Skill |
|---|---|
| Nuxt routes, server rendering, data fetching, and framework conventions | `nuxt` |
| Nuxt 4 hydration, SSR-safe fetching, route rules, and performance | `nuxt4-patterns` |
| Vue components, reactivity, and Composition API | `vue` and `vue-best-practices` |
| Cross-route shared state and stores | `pinia` |
| Tailwind CSS v4 utilities, variants, and configuration | `tailwind-4-docs` |
| Requested UI/accessibility/design review | `web-design-guidelines` |
| Visual direction for a new page or a requested redesign | `frontend-design` |
| Interaction and motion polish (press/hover states, popovers, transitions) | `emil-design-eng` |
| Better Auth configuration, sessions, and email flows | `better-auth-best-practices` |
| Writing and debugging Vitest tests | `vitest` |
| Neon connections, branching, roles, query performance, and egress | `neon-postgres` |
| Neon Functions and `neon.ts` (album expiry) | `neon-functions` |

Version notes:

- The installed `nuxt` skill says it is based on Nuxt 5.x. This repository uses Nuxt 4.6.1; confirm version-specific APIs against `nuxt4-patterns` and the installed package before applying them.
- `tailwind-4-docs` can download a local snapshot of upstream Tailwind documentation that is source-available but not open-source. Do not run its snapshot initializer/refresh script unless the user explicitly accepts the license and download.
- `web-design-guidelines` reviews against a bundled, SHA-pinned snapshot of the Vercel Web Interface Guidelines (`references/command.md`); it does not fetch rules from the network. Use it for relevant UI/a11y review work, not unrelated tasks.
- `frontend-design` and `emil-design-eng` are subordinate to the existing `@theme` tokens and visual language; do not restyle existing screens unless asked. Their React/Motion examples are not a reason to add those packages.
- `better-auth-best-practices` suggests `npx auth@latest migrate`/`generate`. Do not run them here; schema changes are numbered SQL files in `db/migrations/`.
- The `vitest` skill is based on Vitest 5.1.0-beta.1; this repository uses 5.0.4, so confirm newer APIs against the installed package.
- The Neon skills are generic; this repository's setup wins. Keep `pg` with numbered SQL migrations (no Drizzle) and Better Auth (not Neon Auth). Create the runtime database role as `README.md` describes (`LOGIN NOBYPASSRLS NOCREATEROLE` via SQL), not with `neon roles create`. Ask before any command that changes a Neon project (`neon deploy`, `neon config apply`, branch, role, or compute changes) or installs more Neon skills. Confirm newer `neon.ts` options against the installed `@neon/config`.
- `@nuxt/ui`, VueUse, and Vue Test Utils are not installed. Do not use skills as evidence that a corresponding package exists or add a UI/runtime dependency without user approval.

## Do / Don't

- Do read relevant product and implementation docs before changing business behavior.
- Do make focused changes, preserve existing contracts, and run the smallest relevant validation plus the regular tests/typecheck when behavior changes.
- Do update the real files under `.agents/`; consumer directories in `.github/`, `.codex/`, and `.claude/` are symlinks.
- Do distinguish current implementation from proposed/future architecture in docs and agent guidance.
- Don't edit customization through a symlink or duplicate full customization content outside `.agents/`.
- Don't change app source, adopt a component library, or add runtime dependencies while doing agent-customization-only work.
- Don't impose generic skill patterns when they conflict with the project, product spec, or user's scope.
