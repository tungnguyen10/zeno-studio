# Finalize, Results and File Filter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A studio confirms exactly what it finalizes, sees at once which photos need retouching, and can do that and the file filter in English, Vietnamese and Japanese.

**Architecture:** Task 1 adds a confirmation dialog in front of the existing finalize call, guarded by the count the studio confirmed, and rebuilds the results screen on the frozen version. Task 2 translates the browser-only file filter without redesigning it, by turning its sentences into codes. The tasks share no source file and run in separate worktrees.

**Tech Stack:** Nuxt 4.6.1, Vue 3.5, Tailwind 4 tokens, vue-i18n 11.5.3, PGlite + Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-23-v2-i18n-ui-design.md`. **Approved frames:** `docs/superpowers/mockups/2026-12-24-v2/{Finalize,FinalizePhone,FinalizeJa,Results,ResultsPhone}.dc.html`.

## Global Constraints

- No migration, no new dependency, no policy change. Database work goes through `withManagedAlbum` / `withDatabaseContext`.
- Results come only from the frozen version (`selection_version_items`), never from the live selection. Copy and export always cover the whole version.
- Exported files keep their names, columns, column order and encoding. The file filter's CSV reports keep their column names and status values.
- Album titles, file names and notes are never translated. GA4 names and parameters do not change.
- `shared/domain/` and `app/services/` return codes and parameters, never sentences. Screens show errors with `useErrorText()` or a dictionary key, never `error.message`.
- All text in en, vi and ja dictionaries. Vietnamese wording stays as it is today unless this plan changes it. Remove finished files from `tests/domain/i18n-hardcoded-baseline.json`.
- Reuse `app/components/ui/`. No horizontal overflow at 320, 390, 768 and 1440 px. Touch targets at least 44 px.
- RAW files never leave the computer.

## Review Focus

- The client changes the picks between opening the dialog and confirming: nothing is finalized, the studio is told and sees the new picks (Task 1).
- The chosen count breaks the album's limit: the dialog says so and cannot be confirmed (Task 1).
- A version without notes opens on all photos, not on an empty "To retouch" (Task 1).
- A file already at the destination is still skipped, not treated as a blocking conflict, in every language (Task 2).
- A browser failure during scan or copy shows a sentence in the page's language, and the report still says why each file failed (Task 2).

---

### Task 1: Confirm finalizing, and results by what needs work

**Files:**
- Create: `app/components/album/FinalizeDialog.vue`, `i18n/locales/{en,vi,ja}/results.json` (register in `i18n/messages.ts`), `tests/e2e/album-results.spec.ts`, `tests/e2e-i18n/results.spec.ts`
- Modify: `app/components/album/{AlbumWorkspace,AlbumResults,AlbumResultsSummary,AlbumResultsSelection,AlbumResultRow}.vue`, `app/lib/album-results.ts`, `app/pages/{studio,guest}/albums/[albumId]/results.vue`, `server/utils/finalize-body.ts`, `server/albums/selection.ts`, `shared/domain/error-codes.ts`, `i18n/locales/*/{errors,studio}.json`
- Test: `tests/db/album.test.ts` or `tests/db/selection-flow.test.ts`, `tests/e2e/album-workspace.spec.ts`

**Interfaces:**
- `FinalizeAdjustments` gains `expectedCount?: number`; the body accepts a non-negative integer, anything else is `request.invalid`. Omitted keeps today's behaviour.
- New error code `selection.changed` (409), thrown by `finalizeManagedSelection` inside its transaction when `expectedCount` differs from the final set, before anything is written. Copy, vi: "Khách vừa đổi ảnh đã chọn nên chưa chốt. Hãy xem lại rồi chốt." with en and ja equivalents.
- `FinalizeDialog` props `{ title: string; count: number; limit: SelectionLimit; photos: { id: string; sourceFileId: string }[]; busy: boolean }`, `v-model:open`, emits `confirm`.
- Result items sent to the page gain `sourceFileId: string`, `width: number | null`, `height: number | null` from `photos`. `ExportItem` and the export functions do not change.

- [ ] **Step 1: Write failing database tests.** `finalizing with the confirmed count freezes that set` (3 picks, exclude 1, `expectedCount: 2` gives `count: 2`); `finalizing is refused when the client changed the picks` (`expectedCount: 3` against 4 picks: code `selection.changed`, album still `PUBLISHED`, round still open, no `selection_versions` row); `finalizing without a confirmed count works as before`; one API test per invalid `expectedCount` (`-1`, `1.5`, `"2"`).
- [ ] **Step 2: Run them and see them fail,** then implement the server part and see them pass: `npx vitest run tests/db/selection-flow.test.ts tests/api`.
- [ ] **Step 3: Write failing browser tests** in `album-workspace.spec.ts`: the finalize button opens a dialog and sends no request; Cancel and Escape send none and return focus to the button; confirming sends `expectedCount` with the adjustments; a 409 `selection.changed` closes the dialog, reloads the album and shows the message; a count outside the limit names the rule and disables confirming.
- [ ] **Step 4: Build the dialog** as in frames B3/B7: up to six chosen photos already loaded in the page and "+N" for the rest (none loaded: no strip), title `Finalize "{title}"?`, "{count} photos selected, limit {max}", then "Your client can't change the selection after this, unless you reopen the album." Use `canFinalizeSelection` for the limit. While busy the dialog cannot be closed or confirmed twice. `selection_finalize_submitted` is sent on confirm, not on opening.
- [ ] **Step 5: Write failing results tests** in `album-results.spec.ts`: opens on "To retouch" when `notesCount > 0`, else on "All"; the tab counts are `notesCount`, `total - notesCount`, `total`; switching tabs or searching resets paging and ignores late answers; copy and export still cover the whole version from any tab; 500 photos stay virtualized; the guest page shows photos too.
- [ ] **Step 6: Build the results screen** as in frames B4/B9: title and "{n} final photos", the finalized date with version and "This list stays the same unless you reopen the album.", "Find original files" as the main action, then copy and export; tabs To retouch / No notes / All; photo cards with the note first and the file name under it. Keep the file-name search. Show images the way the album page does, through `app/lib/drive-image` helpers with `sourceFileId`; a failed image leaves a plain tile.
- [ ] **Step 7: Translate,** add `tests/e2e-i18n/results.spec.ts` (finalize dialog and results in all three languages: no raw key, no Vietnamese in en/ja, no overflow), update the baseline and `docs/implementation-progress.md`.
- [ ] **Step 8: Run** typecheck, `npm test`, build, Chromium E2E, language E2E on Chromium and WebKit, analytics E2E. Commit.

### Task 2: File filter in three languages

**Files:**
- Create: `i18n/locales/{en,vi,ja}/filter.json` (register in `i18n/messages.ts`), `app/lib/local-filter-error.ts`, `tests/e2e-i18n/file-filter.spec.ts`
- Modify: `app/composables/useLocalPhotoFilter.ts`, `app/services/local-filter/{copyEngine,directoryScanner}.ts`, `app/components/local-filter/*.vue`, `app/pages/tools/file-filter.vue`, `app/pages/{studio,guest}/albums/[albumId]/filter.vue`, `shared/domain/{destination-path,local-filter-reports}.ts` if they hold sentences, the language suggestion component
- Test: the existing local-filter domain and browser tests

**Interfaces:**
- `FilterText = { key: string; params?: Record<string, string | number> }`. The job exposes its messages, errors, warnings and copy reasons as `FilterText`; components translate them, so text on screen follows a language change.
- `conflicts` becomes `{ path: string; kind: 'invalidName' | 'duplicate' | 'exists' }[]`; `blockingConflicts` and `existingConflicts` filter on `kind`. Today they match the Vietnamese suffix `: đã có ở đích`, which breaks when translated.
- `localFilterError(cause: unknown, fallback: string): FilterText` maps known `DOMException` names (`NotAllowedError`, `NotFoundError`, `NoModificationAllowedError`, `QuotaExceededError`, `NotReadableError`) and the project's own thrown codes to keys, anything else to `fallback`. Raw browser text is never shown.

- [ ] **Step 1: Write failing tests:** `localFilterError` for each name and for an unknown error; conflicts by kind, including a destination file name that itself ends in "đã có ở đích"; `copyLocalFiles` and `scanDirectory` returning codes.
- [ ] **Step 2: Implement** the codes in services and composable; keep every state, permission and copy rule as it is. Pass the tests.
- [ ] **Step 3: Reports.** `buildFilterReports` receives reasons already translated to the page's language when the report is built. Columns, status values and file names stay the same; add a test that the vi report is byte-for-byte what it is today for a fixed input.
- [ ] **Step 4: Translate** the components and three pages. Fix only layouts that break with longer text. `/tools/file-filter` has `/vi` and `/ja` URLs: link with `localePath()`.
- [ ] **Step 5: Phone overlap.** On `/tools/file-filter` the language suggestion covers the filter's bottom action bar on phones. Write a failing test at 390 px (the action bar's button is clickable while the suggestion shows), then fix it.
- [ ] **Step 6: Add `file-filter.spec.ts`** for the main flow in three languages with the existing fake directory handles: paste names, scan, preview, copy, result; no raw key, no Vietnamese in en/ja, no overflow; changing language in the preview keeps the names, scan and choices.
- [ ] **Step 7: Run** the same checks as Task 1 Step 8, update the baseline and `docs/implementation-progress.md`. Commit.
