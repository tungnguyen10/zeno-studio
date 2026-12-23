# Note Draft Safety Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A customer's typed photo note is never silently lost or overwritten in the gallery.

**Architecture:** One composable, `useNoteDraft`, owns the single open draft, its autosave timer, its save loop and its conflict state; network calls are injected so it is testable without a browser. `PhotoNotePanel.vue` renders that state. `app/pages/album/[albumId].vue` connects them to the open photo, the heart queue, browser history and page exit. The server gains an optional `expectedCycle` guard.

**Tech Stack:** Nuxt 4.6.1, Vue 3.5, TypeScript, Tailwind 4 tokens, Nitro, PostgreSQL (PGlite in tests), Vitest 5, Playwright 1.64.

**Spec:** `docs/superpowers/specs/2026-12-23-note-draft-admin-link-design.md` (the "ghi chú" parts; the admin link has its own plan)

## Global Constraints

- New UI copy is Vietnamese, exactly as written in this plan. No i18n work.
- No new dependency, migration or GA4 event. `photo_note_saved` keeps its current payload and fires only for `status: 'saved'` with `changed: true`.
- Drafts live in memory only: no localStorage, sessionStorage or IndexedDB.
- Never overwrite on conflict without the customer's choice. Never show "Đã lưu ghi chú" before the server confirms.
- No token or note text in URLs, history state, logs or analytics. The album URL and its `?token=` never change.
- Autosave stays at 800 ms after the last change, one note request in flight at a time.
- `expectedCycle` is optional so pages opened before the deploy keep saving.
- Reuse `app/components/ui/` primitives and `@theme` tokens; touch targets at least 44 px (`min-h-11`).
- Existing E2E mocks omit `cycle` and `currentCycle`; both being `undefined` must keep working.
- Do not restyle or refactor unrelated parts of the gallery page.

## Review Focus

1. Escape pressed while an IME is composing (Japanese, Vietnamese Telex) must not close the photo. (Task 4)
2. Clearing a note to an empty string is a real change and must be saved. (Task 2)
3. A 403 or network failure during save keeps the text, and Retry works afterwards. (Task 2)
4. Typing right after hearting on a slow connection: the note must wait for the selection to be stored, not be rejected with 409. (Task 3)
5. A very long note in the conflict view must scroll inside its box and keep both buttons reachable at 360 px. (Task 3)

---

### Task 1: Server rejects notes from an old selection cycle

**Files:**
- Modify: `server/albums/selection.ts` (`savePhotoNote`)
- Modify: `server/api/album/[albumId]/notes/[photoId].put.ts`
- Test: `tests/db/selection-flow.test.ts`, create `tests/api/album-note.test.ts`

**Interfaces:**
- Produces: `savePhotoNote(pool, access, photoId, body, expectedVersion, expectedCycle?: number): Promise<{ status: 'saved' | 'conflict' | 'stale_cycle'; version: number; body: string; cycle: number; changed: boolean }>`
- Produces: `PUT /api/album/:albumId/notes/:photoId` accepts `{ text, expectedVersion, expectedCycle? }`.

- [ ] **Step 1: Write failing tests.** In `selection-flow.test.ts`, following that file's fixtures, finalize then reopen an album so it is in cycle 2 with the photo selected, then:

```ts
expect(await savePhotoNote(pool, access, photoId, 'Nháp vòng cũ', version, 1))
  .toEqual({ status: 'stale_cycle', cycle: 2, changed: false, version: 0, body: '' })
expect(await getPhotoNote(pool, access, photoId)).toEqual({ body: bodyBefore, version })
expect(await savePhotoNote(pool, access, photoId, 'Vòng mới', version, 2)).toMatchObject({ status: 'saved', cycle: 2 })
expect(await savePhotoNote(pool, access, photoId, 'Trang cũ', version + 1)).toMatchObject({ status: 'saved' })
```

`album-note.test.ts` follows the mocking pattern of `tests/api/guest-access.test.ts` and mocks `savePhotoNote`:
  - `it.each([0, -1, 1.5, '1', null])` as `expectedCycle` rejects with `statusCode: 400` and does not call `savePhotoNote`;
  - `expectedCycle: 2` is passed as the sixth argument; an omitted value passes `undefined`.

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/db/selection-flow.test.ts tests/api/album-note.test.ts`
- [ ] **Step 3: Implement.** In `savePhotoNote`, compare right after `workingAlbum` returns, before the status, photo and selection checks; write nothing on mismatch. In the handler, a present `expectedCycle` must be a positive integer, otherwise 400 with `Vòng chọn không hợp lệ`.
- [ ] **Step 4: Run the same command, expect PASS,** then `npm run typecheck`.
- [ ] **Step 5: Commit** `fix(album): reject notes from an old selection cycle`

---

### Task 2: `useNoteDraft` composable

**Files:**
- Create: `app/composables/useNoteDraft.ts`
- Test: create `tests/domain/note-draft.test.ts` (fake timers, injected functions; import by relative path as `paged-photos.test.ts` does; import Vue APIs explicitly from `vue`)

**Interfaces:**
- Produces:

```ts
export type NoteDraftState = 'idle' | 'loading' | 'load-error' | 'saving' | 'saved' | 'save-error' | 'conflict' | 'stale'
export interface NoteSaveInput { photoId: string; text: string; expectedVersion: number; expectedCycle?: number }
export interface NoteSaveResult { status: 'saved' | 'conflict' | 'stale_cycle'; version: number; body: string; cycle?: number; changed?: boolean }
export interface NoteDraftOptions {
  load: (photoId: string) => Promise<{ body: string; version: number }>
  save: (input: NoteSaveInput) => Promise<NoteSaveResult>
  onSaved?: (result: NoteSaveResult) => void
  onStale?: () => void
  delay?: number // default 800
}
export function useNoteDraft(options: NoteDraftOptions): {
  photoId: Readonly<Ref<string | null>>
  text: Ref<string>
  state: Readonly<Ref<NoteDraftState>>
  conflict: Readonly<Ref<{ body: string; version: number } | null>>
  dirty: ComputedRef<boolean>          // text differs from the last server-confirmed body; false while loading or load-error
  needsAttention: ComputedRef<boolean> // state is save-error, conflict or stale, and dirty
  open(photoId: string, cycle?: number): Promise<void>
  flush(): Promise<boolean>
  keepMine(): Promise<boolean>
  useTheirs(): void
  discard(): void
  close(): void // clears the timer and state; late responses are ignored
}
```

Behaviour the tests pin:

- `flush()` returns `true` when nothing is unsaved. Otherwise it joins the request in flight and keeps saving until the newest text is confirmed. The first `save` call happens synchronously inside `flush()` when nothing is in flight, so it works from `pagehide`.
- `flush()` in `conflict` or `stale` returns `false` without a request. In `save-error` it tries again (this is Retry).
- `status: 'conflict'` whose `body` equals the text that was sent counts as saved with the returned version.
- `status: 'stale_cycle'`, or a rejected save with `statusCode === 409`, gives `stale`, and calls `onStale` once. Any other rejection gives `save-error`.
- Editing in `saved` or `save-error` re-arms the 800 ms timer. No autosave runs in `conflict` or `stale`.
- `keepMine()` saves the draft against `conflict.version`. `useTheirs()` adopts the server body and version. `discard()` restores the last confirmed body, state `idle`.

- [ ] **Step 1: Write failing tests**, one each, with these names:
  - `autosaves once, 800 ms after the last change`
  - `flush saves immediately and calls save synchronously`
  - `flush keeps saving until text typed during a save is confirmed` (first save pending with "A", type "AB", resolve; expect calls `['A', 'AB']`, second with the returned version, then `true`)
  - `never runs two saves at once`
  - `keeps the text on failure and saves it on the next flush` (`statusCode: 403` and a network `Error`)
  - `keeps both versions on conflict and stops autosaving`
  - `keepMine saves against the server version, and a second conflict asks again`
  - `calling keepMine twice sends one request`
  - `useTheirs adopts the server note without a request`
  - `treats a conflict with identical text as saved` (including when the user typed more meanwhile: it then saves the rest)
  - `marks the draft stale on stale_cycle and on 409, keeping the text`
  - `saves an emptied note`
  - `ignores a late load or save response after another photo is opened`
  - `a failed load is not dirty and reopening retries`
- [ ] **Step 2:** `npx vitest run tests/domain/note-draft.test.ts`, expect FAIL (module missing).
- [ ] **Step 3: Implement** with one shared save-loop promise that every caller joins, and a generation counter bumped by `open` and `close`.
- [ ] **Step 4:** Same command, expect PASS; `npm run typecheck`.
- [ ] **Step 5: Commit** `feat(album): add a note draft composable that keeps unsaved text`

---

### Task 3: Note panel, conflict view and heart ordering in the gallery

**Files:**
- Create: `app/components/album/PhotoNotePanel.vue`
- Modify: `app/pages/album/[albumId].vue` (remove `noteText`, `noteSavedText`, `noteVersion`, `noteLoading`, `noteLoadError`, `noteReadRequest`, `noteSaveTimer`, `noteSaving`, `noteDirty`, `saveNote`, `persistNote`)
- Modify: `tests/e2e/analytics.spec.ts` (conflict text)
- Test: create `tests/e2e/note-draft.spec.ts` with its own stateful mock album (at least two photos, `currentCycle`, version-checked notes)

**Interfaces:**
- Consumes: `useNoteDraft` from Task 2, `expectedCycle` and `stale_cycle` from Task 1.
- Produces: page-level `noteDraft` (return value of `useNoteDraft`) and `closePhoto(): Promise<void>`, both used by Task 4; `tests/e2e/note-draft.spec.ts` mock helper reused by Task 4.
- Panel contract: `v-model:text: string`; props `state: NoteDraftState`, `conflict: { body: string; version: number } | null`, `dirty: boolean`; emits `retry`, `reload`, `discard`, `keep-mine`, `use-theirs`.

Panel copy, verbatim:

| State | Text | Buttons |
| --- | --- | --- |
| loading | existing skeleton, `aria-label="Đang tải ghi chú"` | none |
| load-error | `Không tải được ghi chú. Vui lòng thử lại.` | `Thử tải lại ghi chú` |
| idle | `Ghi chú tự lưu khi bạn gõ.` | none |
| saving / saved | `Đang lưu ghi chú…` / `Đã lưu ghi chú` (`role="status"`) | none |
| save-error | `Chưa lưu được ghi chú. Nội dung bạn gõ vẫn còn ở đây.` (`role="alert"`) | `Thử lại`, `Sao chép`, `Bỏ thay đổi` |
| conflict | `Ghi chú này vừa được sửa ở thiết bị khác`; labels `Bản của bạn`, `Bản trên máy kia`; an empty version reads `(để trống)` | `Dùng bản của tôi`, `Dùng bản kia` |
| stale | `Ghi chú này chưa được lưu vì album đã chốt, đã mở vòng chọn mới hoặc ảnh không còn được chọn.` | `Sao chép`, `Bỏ bản nháp` |

The textarea keeps id `focus-note`, label `Ghi chú chỉnh sửa` and placeholder. It is hidden in `conflict` and read-only in `stale`. Each version in the conflict view keeps line breaks and scrolls inside its own `max-h-32` box. Copy feedback is `Đã sao chép ghi chú.`; if the clipboard is blocked, select the textarea text and show `Không sao chép được. Hãy giữ vào phần chữ đang được chọn để sao chép.`

Page rules:

- `save` calls `$fetch(`${root}/notes/${photoId}`, { method: 'PUT', keepalive: true, body: { text, expectedVersion, expectedCycle } })`. `keepalive` is on for every note save.
- Before that PUT, `save` awaits the pending *select* request of the same photo, if there is one. Do not await the whole `selectionQueue`; it can contain an unselect that is itself waiting for the note.
- Unselecting the open photo while `noteDraft.dirty`: flip the heart at once; the queued job first awaits `noteDraft.flush()`. If it returns `false`, do not send the unselect, set the heart back to selected and set `status` to `Chưa bỏ chọn được vì ghi chú chưa lưu.` Ignore further heart presses on that photo until the job ends. With a clean draft, rapid heart presses behave as today.
- `step` and `closePhoto` proceed only if `await noteDraft.flush()` is `true`.
- `onStale` calls `refreshAlbumState()`; a failure sets the existing sync error text.
- The aside renders when the album is `PUBLISHED` or `noteDraft.needsAttention`. The panel renders when the photo is selected or `needsAttention`. When `needsAttention` becomes true, set `noteOpen = true` so mobile shows it, and do not let unselecting collapse it.
- After `Bỏ bản nháp`, reopen the note for the current cycle if the album is still `PUBLISHED`. If `currentCycle` changes while the draft is clean and a photo is open, reopen it too.
- Keep the generic `status` line for selection messages; note messages come only from the panel.

- [ ] **Step 1: Write failing E2E tests** in `note-draft.spec.ts`:
  - `a conflict shows both notes and keeps the customer's text until they choose` (both buttons; "Dùng bản của tôi" sends the server's version)
  - `text typed while moving to the next photo is saved to the photo it was typed on` (note PUT delayed 500 ms)
  - `a failed save keeps the photo open and Thử lại saves it`
  - `unselecting right after typing saves the note before the unselect request` (assert request order)
  - `unselecting with a failing note save puts the heart back`
  - `a note typed right after selecting waits for the selection request` (selection PUT delayed 1500 ms; no note PUT before it completes)
  - `finalizing during typing keeps the draft readable and copyable` (note PUT returns 409 and access returns `FINALIZED`)
  - `a long conflict fits a 360 px screen` (5000 characters per version at 360×640; both buttons scroll into view and are clickable; no horizontal overflow)
- [ ] **Step 2:** `npm run test:e2e -- --project=chromium tests/e2e/note-draft.spec.ts`, expect FAIL.
- [ ] **Step 3: Implement** the panel, then the page.
- [ ] **Step 4:** In `analytics.spec.ts`'s `noteOutcome` test, the mock's conflict body must differ from the typed text, and the conflict case expects `Ghi chú này vừa được sửa ở thiết bị khác`. `photo_note_saved` must still have length 0.
- [ ] **Step 5: Run** `npm run test:e2e -- --project=chromium tests/e2e/note-draft.spec.ts tests/e2e/gallery.spec.ts tests/e2e/gallery-loading.spec.ts tests/e2e/customer-reopen.spec.ts`, `npm run test:e2e:analytics`, `npm test`, `npm run typecheck`. Expect PASS.
- [ ] **Step 6: Commit** `fix(gallery): keep note text through conflicts, failures and unselecting`

---

### Task 4: Back button and page exit

**Files:**
- Modify: `app/pages/album/[albumId].vue`
- Modify: `docs/implementation-progress.md` (row T31–T32: note the draft handling, tested locally only, real devices not checked)
- Test: `tests/e2e/note-draft.spec.ts`

**Interfaces:**
- Consumes: `noteDraft`, `closePhoto()` and the mock helper from Task 3.

Rules:

- Opening the viewer calls `history.pushState({ ...history.state, zenoViewer: true }, '')` once, unless `history.state?.zenoViewer` is already true. Moving between photos adds nothing. Keep Vue Router's own state fields.
- All closing goes through `popstate`. ✕ and Escape call `closePhoto()`, which flushes and, if that returns `true`, calls `history.back()`; the `popstate` handler then hides the viewer and restores focus.
- `popstate` with the viewer open and a dirty draft: push the viewer entry again at once, then call `closePhoto()`. With a clean draft: hide the viewer.
- `visibilitychange` to hidden and `pagehide` call `void noteDraft.flush()`.
- `beforeunload` calls `event.preventDefault()` only while `noteDraft.dirty`.
- `onBeforeRouteLeave`: if `await noteDraft.flush()` is `false`, return `window.confirm('Ghi chú chưa được lưu. Rời trang và bỏ bản nháp?')`.
- `handleFocusKey` returns early when `event.isComposing`.
- Remove every listener on unmount.

- [ ] **Step 1: Write failing E2E tests**:
  - `Back closes the photo, keeps the album open, URL and scroll position` (scroll far enough that the photo is below the first screen)
  - `Back within 300 ms of typing saves the note`
  - `Back with a failing save keeps the photo and text, and works again after Thử lại`
  - `one Back leaves the viewer after moving through several photos`
  - `closing with ✕ leaves no extra history entry` (open and close twice, then one `goBack` reaches the page visited before the album)
  - `leaving the page sends the unsaved note` (accept the `beforeunload` dialog; the mock receives the PUT)
  - `warns before unload only while text is unsaved`
  - `Escape during IME composition does not close the photo` (dispatch a `KeyboardEvent` with `isComposing: true`)
- [ ] **Step 2:** `npm run test:e2e -- --project=chromium tests/e2e/note-draft.spec.ts`, expect the new tests to FAIL.
- [ ] **Step 3: Implement** the rules above.
- [ ] **Step 4: Run** the full checks: `npm run typecheck`, `npm test`, `npm run build`, `npm run test:e2e -- --project=chromium`, and `npm run test:e2e -- --project=webkit tests/e2e/note-draft.spec.ts`. If WebKit is not installed, report that instead of installing it. Expect PASS.
- [ ] **Step 5: Commit** `fix(gallery): save notes on exit and let Back close the photo`
