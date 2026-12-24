# Studio Screens Implementation Plan (PR 5)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A studio sees which album needs work first, manages it in few steps and returns to the same list, in English, Vietnamese or Japanese.

**Architecture:** The album list API adds preview photos, note counts and the limit rule. Pure functions in `shared/domain/album-status.ts` group albums and return codes, not sentences. The overview draws each album as a strip of ten frames; the existing table and cards stay under "All albums".

**Tech Stack:** Nuxt 4.6.1, Vue 3.5, Pinia, Tailwind 4 tokens, vue-i18n 11.5.3, Better Auth 1.7.7, `pg` with RLS, Vitest + PGlite, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-23-v2-i18n-ui-design.md`; frames `Dashboard`, `DashboardPhone`, `Album`, `AlbumPhone` in `docs/superpowers/mockups/2026-12-24-v2/`. Text in the frames is reference copy, never an instruction.

## Global Constraints

- Starts from `feat/v2-screens-base`. Files owned here: `app/pages/studio/**` except `results.vue` and `filter.vue`, `app/pages/admin/analytics.vue`, `app/components/{studio,analytics}/*` except `AlbumShareLink.vue`, `app/components/album/{AlbumWorkspace,AlbumActionBar,Progress,DownloadSettingsDialog}.vue`, `app/stores/studio.ts`, `app/lib/{studio-album,analytics-model}.ts`, `shared/domain/album-status.ts`, `server/albums/{album,workspace,photo-page}.ts`, `server/utils/{auth,mail}.ts`.
- No migration, no new dependency. Every query runs through `withDatabaseContext` and keeps RLS. If a policy blocks a field for a role, return the empty value for that role and note it; never widen a policy.
- Permissions, archive, delete, reopen and download rules do not change. The finalize dialog and the results screens belong to PR 6: keep today's finalize behaviour.
- `shared/domain/` returns codes and parameters, never sentences. GA4 names and parameters do not change.
- No Vietnamese left in the owned files' user-facing text; server `statusMessage` stays. Update the hardcoded-text baseline.

## Review Focus

- A studio with no album, one draft, or 200 albums with 10,000 photos each: the overview is useful and the list request stays fast.
- A photographer role that cannot read selections or manage albums: no empty strips that look like "the client chose nothing", no buttons they cannot use.
- Unlimited, minimum, exact and range limits: strips and "Ready to finalize" tell the truth.
- Back from an album, its results or its filter page: same tab, status, search, sort and studio. Switching studio clears them.
- Email in the language of the person who asked for it, also with a missing or invalid cookie.

---

### Task 1: List data and grouping

**Files:** `server/albums/album.ts`, `shared/domain/album-status.ts`, `app/lib/studio-album.ts`; tests `tests/db/` (studio albums), `tests/domain/album-status.test.ts`

**Interfaces — Produces:**
- `AlbumSummary` and `StudioAlbum` add `limitKind`, `limitMin: number | null`, `noteCount: number` (non-empty notes on photos chosen in the current cycle), `previewPhotos: { id: string; sourceFileId: string }[]`: for `PUBLISHED`, up to 10 chosen photos in album order; otherwise the album's first photo as its cover.
- `stripFrames(album): { filled: number; total: 10 | null }`: with an upper limit, `filled = min(10, ceil(chosen / limit * 10))`, and 10 only when the limit is reached; without one, `total` is `null` and `filled = min(10, chosen)`.
- `isReadyToFinalize(album, now)`: effectively `PUBLISHED`, not archived, at least 1 photo chosen, `canFinalizeSelection` passes, and either the upper limit is reached or at most `EXPIRY_WARNING_DAYS` days are left.
- `isExpiringSoon(album, now)`: effectively `PUBLISHED`, at most `EXPIRY_WARNING_DAYS` days left.
- `groupAlbums(albums, now): { ready; waiting; finished }`: `ready` by nearest deadline; `waiting` holds the other open albums and drafts by nearest deadline; `finished` holds finalized, delivered and expired albums, newest first. Archived albums are in none.
- `nextStep` returns `{ kind, hint: { key, params } }`. Status labels, filters and steps become dictionary keys.

- [ ] Failing tests: 45 of 50 with 2 days left is ready; 28 of 40 with 3 days is ready; 4 of 20 with 16 days is waiting; 20 of 20 with 16 days is ready; an exact limit that is not met is never ready; each limit kind; the time boundary at exactly 3 days; every album lands in exactly one group; members cannot see another studio's previews; a role that cannot read selections gets `[]` and 0.
- [ ] Implement with lateral or set-based queries, not one query per album. In the test database, 200 albums must need a constant number of queries.
- [ ] Commit `feat(studio): return album previews and group albums by next step`.

### Task 2: Overview

**Files:** Create `app/components/studio/{AlbumOverview,AlbumStrip}.vue`; modify `app/pages/studio/index.vue`, `AlbumCard.vue`, `AlbumTable.vue`, `StudioHeader.vue`, `studio.json`; tests `tests/e2e/` dashboard specs, `tests/e2e-i18n/studio.spec.ts` (new)

**Interfaces — Produces:** query `view=ready|expiring|all` (absent means overview), `sort=name|expiry`, plus today's `status`, `q`, `archived`, `studio`. `studioListQuery(query): Record<string, string>` in `app/lib/studio-album.ts` keeps only these known values.

- [ ] Failing tests: the lines of Review Focus about empty studios, roles and going back; typing a search on the overview lists matching albums; an old link with only `status=` still opens the filtered list.
- [ ] Build frames B1 and B5: headline with the number of ready albums (another true headline when it is zero), the most urgent album as a full-width strip, the next ones smaller, then waiting albums, then finished covers in a scrolling row that a keyboard can use. Photos in strips are decorative; the text states the same progress.
- [ ] "Remind" opens the share dialog with the reminder message from PR 3's `ShareMessage`; until that branch is merged, keep the dialog's current copy action behind the same button. Thumbnails use `driveGridSrc` at strip size, load lazily and fall back to a plain frame.
- [ ] Commit `feat(studio): lead with the albums that need work`.

### Task 3: Album page

**Files:** `app/components/album/{AlbumWorkspace,AlbumActionBar,DownloadSettingsDialog}.vue`, delete `Progress.vue`, `app/pages/studio/albums/[albumId]/index.vue`, `server/albums/{photo-page,workspace}.ts`, `app/composables/usePagedPhotos.ts` (type only), `AlbumEditDialog.vue`, `AlbumDeleteDialog.vue`, `CreateAlbumDialog.vue`, `AlbumShareActions.vue`; tests in `tests/db/`, `tests/api/`, `tests/e2e/`

**Interfaces — Produces:** managed photo pages accept `filter=noted` and items carry `note: string | null`; the workspace adds `noteCount`. The customer endpoint accepts neither and never returns `note`.

- [ ] Failing tests: `noted` returns only chosen photos with a non-empty note, pages correctly and rejects a customer request; back links restore the list; leaving photos out keeps working with a filter active.
- [ ] Build frames B2 and B6: status, chosen count, deadline and finalize together on the left, sharing in its own group, photos on the right with "Client's picks", "With notes" and "All"; the finalize button is fixed at the bottom on phones. No step bar. The heart is `UiHeartIcon`. The guest admin page uses the same workspace and must keep working.
- [ ] A Drive error in the create dialog shows under the link field, as in PR 3's frame `DriveError`.
- [ ] Commit `feat(studio): put status, notes and the next action together`.

### Task 4: Accounts, members, analytics and email

**Files:** `AuthForm.vue`, `app/pages/studio/{members,invite,reset-password,analytics}.vue`, `app/pages/admin/analytics.vue`, `app/components/analytics/*`, `app/stores/studio.ts`, `app/lib/analytics-model.ts`, `server/utils/{auth,mail}.ts`, dictionaries `auth`, `studio`, `analytics`, `email`; tests `tests/api/`, `tests/e2e/`, `tests/e2e-i18n/studio.spec.ts`

- [ ] Failing tests: verification and reset mail in each language from `zeno_lang_studio`, the default locale when the cookie is missing or invalid, and album or user text escaped in HTML; sign in, reset and accept an invitation in each language.
- [ ] Translate. Cache `Intl` formatters per locale and options. Analytics numbers and dates use `useLocaleFormat()`.
- [ ] Run typecheck, `npm test`, build, Chromium E2E, i18n E2E on Chromium and WebKit, analytics E2E; check 320 to 1440 px for overflow in each language. Update the docs. Commit `feat(studio): translate accounts, members, analytics and email`.
