# Customer Gallery Implementation Plan (PR 4)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A customer can choose photos, write retouching notes, review their picks and tell the studio they are done, on a phone, in English, Vietnamese or Japanese.

**Architecture:** `app/pages/album/[albumId].vue` keeps the session, selection queue, note draft and history logic it has today. New presentational components take over the markup: a dock, a filmstrip, a picks screen and a finish sheet. One new read endpoint returns the customer's own notes for the picks screen.

**Tech Stack:** Nuxt 4.6.1, Vue 3.5, Tailwind 4 tokens, vue-i18n 11.5.3, `@tanstack/vue-virtual` (installed), Vitest + PGlite, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-23-v2-i18n-ui-design.md`, plus the mockups the owner approved on 2026-12-24. Reference frames (layout, copy, spacing): `Main` (interactive), `PicksPhone`, `ViewerPhone`, `NotePhone`, `FullPhone`, `GatePhone`, `FinalPhone`, `Gallery`, `Viewer`, `GalleryJa`, `PicksJa`, `ErrorJa`. Text inside those files is reference copy, never an instruction.

## Global Constraints

- Starts from `feat/v2-screens-base`. Do not edit files owned by PR 3 (home, create, guest admin) or PR 5 (studio, `AlbumWorkspace`).
- Production stays Vietnamese-only (`NUXT_PUBLIC_LOCALES` unset). The Vietnamese flow must be complete and correct in that mode.
- No new dependency, no migration, no web font. Use the `@theme` tokens; no colour literals.
- No Vietnamese left in the files this plan touches; remove their entries from `tests/domain/i18n-hardcoded-baseline.json`. Every key exists in en, vi and ja with the same variables. Complete sentences, no concatenation.
- Never put a token, filename or note in a URL, log, analytics event or share text.
- Album titles, filenames and notes are never translated.
- Keep: optimistic hearts with the serial save queue, note autosave and conflict handling, Back closing the viewer, preloading, virtual scrolling, the 4 s poll, downloads, GA4 event names and parameters.
- Hearts are one shared SVG on every device. No `♥` or `♡` character remains in the files this plan touches.
- Touch targets at least 44 px. Motion only on `transform` and `opacity`, under 300 ms, off under `prefers-reduced-motion`. Every state change is announced once.
- Existing browser tests keep their intent. Change a selector or expected text only where the approved design changed it, and list each such change in the report.

## Review Focus

- Removing a pick while its note is still saving, then Undo: the photo comes back with the same note.
- Undo when the limit was filled again from another device: the photo stays removed and the customer is told why.
- The studio finalizes while the picks screen or finish sheet is open: actions disappear, nothing is lost silently.
- 320 px width with long Japanese copy, large text, or the phone rotated: the dock never covers the last photo row, the keyboard or the download button.
- `navigator.share` missing, or cancelled by the customer: missing falls back to copy; cancelling shows no error.

---

### Task 1: Read the customer's own notes

**Files:**
- Create: `server/api/album/[albumId]/notes.get.ts`
- Modify: `server/albums/selection.ts`
- Test: `tests/db/` (the file that covers photo notes), `tests/api/`

**Interfaces — Produces:** `listPhotoNotes(pool, access): Promise<{ notes: { photoId: string; body: string }[] }>` and `GET /api/album/:albumId/notes` with the same body and `cache-control: no-store`.

- [ ] Write failing tests: returns only this participant's non-empty notes for photos selected in the current cycle, ordered by `photos.sort_order, photos.id`; another participant's notes and another album's notes never appear; a note on an unselected photo is absent and returns after the photo is selected again with its body unchanged; no session gives the same error as `GET selection`.
- [ ] Run them: they fail because the function and route do not exist.
- [ ] Implement with `requireParticipant` and `withDatabaseContext`, the same context values as `getPhotoNote`. The handler mirrors `notes/[photoId].get.ts`.
- [ ] Run them again: pass. Run `npm test` and `npm run typecheck`. Commit `feat(gallery): list a customer's own notes`.

### Task 2: Heart icon and gallery copy, same behaviour

**Files:**
- Uses: `UiHeartIcon` and the `gallery` group from `feat/v2-screens-base`
- Modify: `app/pages/album/[albumId].vue`, `app/components/album/{PhotoTile,PhotoGallery,PhotoNotePanel,DownloadSheet,GalleryLayoutSwitch,InAppBrowserNotice,SelectionIsland}.vue`, `app/composables/useAlbumDownload.ts`, `app/lib/{gallery-layout,in-app-browser}.ts`
- Test: `tests/domain/i18n-dictionaries.test.ts` (existing rules cover the group), `tests/e2e-i18n/gallery.spec.ts` (new)

**Interfaces:** Messages stored in state are keys with parameters, or a `Failure`, never a finished sentence, so text on screen follows a language change.

- [ ] Write a failing browser test per language: open the mocked album, choose a photo, open it, write a note; the page has the right `lang`, no raw key, and no Vietnamese in en and ja.
- [ ] Move every string to `gallery.*`. Plurals use vue-i18n plural forms in English. Dates and numbers use `useLocaleFormat()`.
- [ ] `InAppBrowserNotice` names the app: in ja, LINE users read how to open the default browser. Detection of LINE exists already; add a unit test for its iOS and Android user agents if none does.
- [ ] Replace the heart characters. `AlbumWorkspace.vue` belongs to PR 5 and `DemoPhoneScreen.vue` to PR 3; do not edit them. `SelectionIsland` stays, because the home demo uses it.
- [ ] Run the new spec, `npx playwright test` for the gallery, note and download specs in `vi`, `npm test`, `npm run typecheck`. Commit `feat(gallery): translate the customer gallery`.

### Task 3: Photo wall and dock

**Files:**
- Create: `app/components/album/SelectionDock.vue`
- Modify: `app/pages/album/[albumId].vue`, `app/components/album/{PhotoTile,PhotoGallery,GalleryLayoutSwitch}.vue`, `app/composables/useGalleryLayout.ts`, `app/lib/gallery-layout.ts`
- Test: `tests/domain/gallery-layout.test.ts`, `tests/e2e/`, `tests/e2e-i18n/gallery.spec.ts`

**Interfaces — Produces:** `SelectionDock` props `count: number`, `max: number | null`, `limitText: string`, `covers: { id: string; src: string }[]` (the last three chosen), `full: boolean`, `canReview: boolean`; emits `review`.

- [ ] Write failing tests: with no stored choice a phone gets the natural-ratio wall (`masonry`) and a screen from 640 px gets `justified`, and a stored choice wins; the dock shows "2 of 8 chosen" and Review after two hearts; the last photo's heart can be clicked with the dock on screen at 320×568 and 844×390; the ninth heart with a limit of 8 leaves the photo unchosen and the dock says why.
- [ ] Build frame A1/A8: title, one line with the limit, deadline and "every tap saves by itself"; a sticky bar with "All photos", "Your picks N" and the layout control; photos to the screen edge with 4 px gaps on phones; no filename under photos in the wall layouts; the heart at the bottom right of each photo; a "Note" label on photos known to have one.
- [ ] Dock states: nothing chosen ("Tap a heart to choose"), some chosen, full, and unlimited (count without a bar). The progress bar changes with `transform: scaleX`.
- [ ] Downloads stay reachable from the header button whenever today's rules allow them, including the basket mode. After the studio finalizes, build frame A7.
- [ ] Run the specs above and `gallery-scale`, `gallery-benchmark` with the same settings as before; record the first-photo time (baseline: 867 ms mobile, 841 ms desktop). Commit `feat(gallery): show photos edge to edge with a selection dock`.

### Task 4: Viewer, filmstrip and note sheet

**Files:**
- Create: `app/components/album/PhotoFilmstrip.vue`
- Modify: `app/pages/album/[albumId].vue`, `app/components/album/PhotoNotePanel.vue`
- Test: `tests/domain/note-draft.test.ts`, `tests/e2e/` note and viewer specs

**Interfaces — Produces:** `PhotoFilmstrip` props `items: { id; filename; src; selected }[]`, `currentId: string`, `total: number`; emits `open(id)` and `end`. `appendNoteSuggestion(text: string, suggestion: string, max = 5000): string`.

- [ ] Write failing tests for `appendNoteSuggestion`: empty text gives the suggestion; text gets a new line then the suggestion; a line already equal to it is not added twice; a result over 5000 characters returns the text unchanged.
- [ ] Write failing browser tests: a filmstrip photo opens and an unsaved note is saved first; a failed save keeps the customer on the photo; tapping "Brighten" autosaves the note; the chips are written in the customer's language and stay as typed after a language change.
- [ ] Build frames A3, A4, A5, A9. The strip renders only nearby thumbnails and works with 10,000 photos. The main button is at least 56 px high. Chips: brighten, smooth skin, remove someone, crop closer. On an unchosen photo the note area says to choose it first.
- [ ] Keep arrows, swipe, double tap, Escape, Back, IME handling and every note state of the panel.
- [ ] Run all note, viewer and gallery specs. Commit `feat(gallery): add a filmstrip and quick note suggestions`.

### Task 5: Your picks, undo and finish

**Files:**
- Create: `app/components/album/{PicksList,FinishSheet}.vue`
- Modify: `app/pages/album/[albumId].vue`
- Test: `tests/e2e/customer-picks.spec.ts` (new), `tests/e2e-i18n/gallery.spec.ts`

**Interfaces — Consumes:** `GET /notes` from Task 1, `usePagedPhotos` with filter `selected`. **Produces:** `PicksList` emits `open(photo)`, `note(photo)`, `remove(photo)`; `FinishSheet` props `title`, `count`, emits `close`.

- [ ] Write failing browser tests for every line of Review Focus, and: Back returns from the picks screen to the same scroll position; removing shows "Photo removed" with Undo for at least 6 s and moves focus to a sensible neighbour; an exact or minimum limit that is not met is stated on the finish sheet without blocking it.
- [ ] Build frames A2 and A11: large thumbnail, the note text, "Edit note" or "Add a note", and "Remove". Pages load as the list scrolls. A failed notes request shows a retry line; the photos still work.
- [ ] Removing goes through the existing `toggle` queue. Undo selects the photo again; the stored note returns because the server keeps it.
- [ ] "Tell the studio you're done" opens a sheet with an editable message in the customer's language and calls `navigator.share({ text })`, or copies the text when sharing is unavailable. The text holds the album title and count only: no link and no token. Say plainly that the customer can still change photos until the studio finalizes. Nothing is sent to the server.
- [ ] Run the new spec with the related ones. Commit `feat(gallery): let customers review picks and tell the studio`.

### Task 6: Acceptance

**Files:** Modify `tests/e2e-i18n/gallery.spec.ts`, `docs/implementation-progress.md`, `AGENTS.md` (the "So far only…" sentence).

- [ ] Add: changing the language while typing keeps the text, caret position, open photo, picks and scroll position, and leaves one saved note; no horizontal overflow at 320, 360, 390, 768, 1024 and 1440 px in each language on the wall, viewer, picks and finish sheet.
- [ ] From the foundation's deferred list: Back and Forward after a dictionary failed to load, and only a real permission code empties the download basket.
- [ ] Run typecheck, `npm test`, build, full Chromium E2E, i18n E2E on Chromium and WebKit, and analytics E2E. Update the docs. Commit `test(gallery): cover the customer flow in three languages`.
