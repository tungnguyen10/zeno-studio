# API Error Codes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every API failure carries a stable code, and every screen turns it into one readable sentence in the active language.

**Architecture:** `shared/domain/error-codes.ts` owns the code list. Server code throws errors that must name a code; the HTTP body carries it in `data.code` next to today's Vietnamese `statusMessage`. The client has one function, `errorText`, that maps a code to `errors.*` dictionary copy and otherwise uses a safe sentence for the action.

**Tech Stack:** Nuxt 4.6.1, h3, vue-i18n 11.5.3, Better Auth 1.7.7, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-23-v2-i18n-ui-design.md`, section "Lỗi từ API".

## Global Constraints

- Response shape: `{ "statusCode": 409, "statusMessage": "…", "data": { "code": "album.expired" } }`. HTTP statuses do not change. `params` is added only when a message needs a value; none does today.
- Keep every Vietnamese `statusMessage` until the release PR, so tabs open on the old version keep working.
- Never show `cause.message`, an API path, an HTTP method or a raw key to a user.
- Unknown code, missing code, network failure or timeout: show the safe sentence for the action.
- An unexpected server exception stays a plain 500 with no code and no internal detail.
- GA4 error classification depends on HTTP status only and does not change.
- Every code has non-empty en, vi and ja copy. Complete sentences; polite, short Japanese.
- No new dependency, no migration. Default mode stays Vietnamese.

## Review Focus

- Offline or timeout while saving: a safe sentence, never `[PUT] "/api/…": <no response>`.
- A 500 with an HTML or empty body (platform error page): the safe sentence, no crash on a missing `data`.
- `useFetch` errors on the two filter pages nest the body differently from `$fetch`: the code must still be found.
- An error already on screen when the language changes: it must follow the new language, not stay in the old one.
- A download response read with `fetch`, not `$fetch`: its JSON body must give the same sentence.

---

### Task 1: Codes on the server

**Files:**
- Create: `shared/domain/error-codes.ts`, `server/utils/api-error.ts`
- Modify: `server/studios/error.ts`, `server/utils/studio-api.ts`, every file under `server/` that calls `new StudioOperationError(` or `createError(`
- Test: `tests/domain/error-codes.test.ts`, `tests/api/error-shape.test.ts`

**Interfaces — Produces:**
- `ERROR_CODES: readonly string[]` (as const), `type ErrorCode`, `isErrorCode(value: unknown): value is ErrorCode`
- `new StudioOperationError(message: string, statusCode: <existing union>, code: ErrorCode)`
- `apiError(statusCode: number, code: ErrorCode, statusMessage: string): H3Error`, using `createError` imported from `h3`, with `data: { code }`

`code` is a required argument, so the typechecker finds every missed throw.

| Code | Existing cases it covers |
| --- | --- |
| `request.invalid` | malformed IDs, versions, cursors, page sizes, filters, search, formats, photo lists, counts, download request, missing body fields, invalid role, invalid date range, "Không thể tạo danh sách chọn" |
| `auth.required` / `auth.emailUnverified` | 401 "Cần đăng nhập" / 403 "Cần xác minh email" |
| `permission.denied` | the generic "Không có quyền …" and "Chỉ chủ studio …" cases, GA4 admin access, "Cài đặt … không truy cập được" |
| `studio.nameInvalid` | "Studio name must be 1–120 characters" |
| `invite.emailInvalid` / `invite.invalid` / `invite.used` / `invite.wrongAccount` / `invite.notFound` | invitation cases |
| `member.notFound` | role change or removal of a missing member |
| `album.titleInvalid` / `album.limitInvalid` / `album.expiryInvalid` / `album.detailsInvalid` | "Tên album…", "Giới hạn chọn…", "Hạn album…", "Thông tin album…" and "Thiếu link Drive hoặc tên album" |
| `album.notFound` | 404 album or album settings |
| `album.expired` | 409/410 "Album đã hết hạn", "không tồn tại hoặc đã hết hạn" |
| `album.unavailable` | 410 "không còn truy cập được" |
| `album.notPublished` / `album.publishBlocked` / `album.editLocked` / `album.deleteLocked` / `album.createLimited` | the matching 409 and 429 cases |
| `album.claimFailed` | "Không thể nhận album bằng link hoặc studio này" |
| `link.invalid` | 403 customer link, participants and join cases |
| `link.adminRequired` / `link.adminInvalid` | "Cần link quản trị album" / "Link quản trị không hợp lệ…" |
| `selection.closed` / `selection.notFinalized` / `selection.finalizeBlocked` / `selection.limitNotMet` / `selection.reopenBlocked` / `selection.joinRequired` | selection cases |
| `note.closed` / `note.photoNotSelected` / `note.invalid` | note cases |
| `photo.notFound` / `photo.loadFailed` | 404 / 502 photo cases |
| `drive.linkInvalid` / `drive.noAccess` / `drive.empty` / `drive.tooManyPhotos` / `drive.busy` / `drive.unavailable` | Drive cases; the drive gate, API key and temporary failures use `drive.unavailable`, rate limits use `drive.busy` |
| `download.notAllowed` / `download.ticketInvalid` / `download.changed` / `download.empty` / `download.tooLarge` / `download.originalUnavailable` / `download.limited` | download cases; "hãy lập lại kế hoạch tải" is `download.changed` |
| `analytics.unavailable` / `analytics.busy` / `analytics.disabled` | GA4 and gallery counter cases |
| `server.notConfigured` | other missing configuration, "Không xác định được địa chỉ truy cập" |

- [ ] **Step 1: Write the failing tests.** `error-codes.test.ts`: codes are unique and match `/^[a-z]+\.[a-zA-Z]+$/`; `isErrorCode('album.expired')` is true; `isErrorCode('constructor')`, `isErrorCode(null)` are false; a source scan finds no `createError(` under `server/` outside `server/utils/api-error.ts`. `error-shape.test.ts`: `studioApi` rejects a `StudioOperationError('Album đã hết hạn', 409, 'album.expired')` with `statusCode` 409, the same `statusMessage` and `data` equal to `{ code: 'album.expired' }`; a plain `Error('db secret')` is rethrown unchanged with no code.
- [ ] **Step 2:** Run `npx vitest run tests/domain/error-codes.test.ts tests/api/error-shape.test.ts`. Expected: FAIL, modules missing.
- [ ] **Step 3:** Implement the code list, the class argument, `apiError` and `studioApi`.
- [ ] **Step 4:** Convert every throw using the table. Do not change statuses or `statusMessage`. A thrown `InvalidDriveFolderLinkError` must reach the client as `drive.linkInvalid`; check its current mapping. If a case fits no row, pick the closest code and list it in the report.
- [ ] **Step 5:** Extend the existing API and DB tests that cover an expired album, a wrong invitation account, an invalid link, a non-public Drive folder and a download without permission so each asserts its code.
- [ ] **Step 6:** Run `npm run typecheck` and `npm test`. Expected: PASS.
- [ ] **Step 7:** Commit: `feat(api): give every error a stable code`.

---

### Task 2: One function that turns an error into text

**Files:**
- Create: `i18n/locales/{en,vi,ja}/errors.json`, `app/lib/error-code.ts`, `app/composables/useErrorText.ts`
- Modify: `i18n/messages.ts`
- Test: `tests/domain/error-code.test.ts`, `tests/domain/i18n-dictionaries.test.ts`

**Interfaces**
- Consumes: `ERROR_CODES`, `isErrorCode`.
- Produces:
  - `errorCodeOf(cause: unknown): ErrorCode | null`, pure and never throwing. It accepts a `$fetch` error (`cause.data.data.code`), a Nuxt `useFetch` error, a parsed JSON body (`body.data.code`) and an instance of `CodedError`.
  - `class CodedError extends Error { constructor(readonly code: ErrorCode) }` for client code that reads a `Response` itself.
  - `authErrorKey(code: unknown): string | null` for Better Auth.
  - `useErrorText(): { errorText(cause: unknown, action: ActionKey): string; authErrorText(error: { code?: string; status?: number }, action: ActionKey): string }`
- Dictionary: `errors.code.<group>.<name>`, `errors.auth.<name>`, `errors.action.<ActionKey>`. `ActionKey` is a union exported from `app/lib/error-code.ts`.

| ActionKey | English | Vietnamese |
| --- | --- | --- |
| `loadAlbum` | Couldn't load the album. Try again. | Không tải được album. Vui lòng thử lại. |
| `loadAlbums` | Couldn't load your albums. Try again. | Không tải được danh sách album. Vui lòng thử lại. |
| `loadPhotos` | Couldn't load the photos. Try again. | Không tải được ảnh. Vui lòng thử lại. |
| `loadResults` | Couldn't load the results. Try again. | Không tải được kết quả. Vui lòng thử lại. |
| `loadStudio` | Couldn't load your studio. Try again. | Không tải được studio. Vui lòng thử lại. |
| `loadMembers` | Couldn't load the members. Try again. | Không tải được thành viên. Vui lòng thử lại. |
| `loadAnalytics` | Couldn't load the report. Try again. | Không tải được báo cáo. Vui lòng thử lại. |
| `createAlbum` | Couldn't create the album. Try again. | Không tạo được album. Vui lòng thử lại. |
| `publish` | Couldn't publish the album. Try again. | Không xuất bản được album. Vui lòng thử lại. |
| `finalize` | Couldn't finalize the album. Try again. | Không chốt được album. Vui lòng thử lại. |
| `reopen` | Couldn't reopen the album. Try again. | Không mở lại được album. Vui lòng thử lại. |
| `save` | Couldn't save. Try again. | Không lưu được. Vui lòng thử lại. |
| `delete` | Couldn't delete the album. Try again. | Không xóa được album. Vui lòng thử lại. |
| `download` | Couldn't download the photos. Try again. | Không tải xuống được ảnh. Vui lòng thử lại. |
| `export` | Couldn't export the file. Try again. | Không xuất được file. Vui lòng thử lại. |
| `invite` | Couldn't update the invitation. Try again. | Không cập nhật được lời mời. Vui lòng thử lại. |
| `member` | Couldn't update the member. Try again. | Không cập nhật được thành viên. Vui lòng thử lại. |
| `auth` | Couldn't complete that. Try again. | Không thể hoàn tất. Vui lòng thử lại. |

Better Auth codes: `INVALID_EMAIL_OR_PASSWORD`, `INVALID_EMAIL`, `EMAIL_NOT_VERIFIED`, `PASSWORD_TOO_SHORT`, `PASSWORD_TOO_LONG`, `USER_ALREADY_EXISTS` and `USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL` (same copy), `INVALID_TOKEN` and `TOKEN_EXPIRED` (same copy), plus HTTP 429 as "too many attempts". Anything else uses the action sentence. Check that sign-up's current behaviour does not begin to reveal whether an email exists.

Vietnamese copy starts from the current `statusMessage`, corrected where it names an internal concept: the drive gate, API key, ticket and configuration messages tell the user what to do ("Nguồn Google Drive chưa sẵn sàng. Vui lòng thử lại sau hoặc liên hệ người quản trị.") and the "Studio name must be…" message gets Vietnamese copy.

- [ ] **Step 1: Write the failing tests.** `errorCodeOf` returns the code for each accepted shape, and null for `null`, `undefined`, a string, `new Error('x')`, an HTML string body, an unknown code, and an object whose `data` getter throws. In the dictionary test: the leaf keys of `errors.code` equal `ERROR_CODES` exactly, in all three languages.
- [ ] **Step 2:** Run `npx vitest run tests/domain/error-code.test.ts tests/domain/i18n-dictionaries.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement and write the copy in three languages.
- [ ] **Step 4:** Run the Step 2 command and `npm run typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(i18n): translate API error codes`.

---

### Task 3: Screens use it

**Files:**
- Delete: `app/lib/studio-album-error.ts`, `tests/domain/studio-album-error.test.ts`
- Modify: `app/composables/usePagedPhotos.ts`, `app/composables/useAlbumDownload.ts`, `app/stores/studio.ts`, `app/components/studio/{AlbumEditDialog,AlbumDeleteDialog,AuthForm}.vue`, `app/components/album/{AlbumResults,AlbumWorkspace}.vue`, `app/pages/create.vue`, `app/pages/studio/{index,invite,members,analytics,reset-password}.vue`, `app/pages/studio/albums/[albumId]/{index,filter}.vue`, `app/pages/guest/albums/[albumId]/{index,filter}.vue`, `app/pages/admin/analytics.vue`, `app/pages/album/[albumId].vue`, and every other importer of `studioAlbumErrorMessage`
- Test: `tests/e2e-i18n/errors.spec.ts`, `tests/domain/error-display.test.ts`, existing E2E mocks

**Interfaces:** Consumes everything Task 2 produces.

Store the failure (`cause` plus `ActionKey`) and compute the sentence in the template or a `computed`, so it follows a language change. Shared state that is not a component (`usePagedPhotos`, `useAlbumDownload`, the Pinia store) exposes the failure, not a sentence. Local-only copy in these files stays Vietnamese until its own PR.

`useLocalPhotoFilter` and `copyEngine` report browser file errors, not API errors; they belong to the results PR and are out of scope.

- [ ] **Step 1: Write the failing tests.**
  - `error-display.test.ts` scans `app/` (except `useLocalPhotoFilter.ts` and `copyEngine.ts`) and finds no `cause.message`, `error.message` or `.statusMessage`.
  - `errors.spec.ts`, in en, vi and ja: `/create` with a mocked 422 `drive.noAccess` shows that code's sentence; the customer album with an aborted access request shows the `loadAlbum` sentence and the page text contains neither `/api/` nor `[GET]`; `/studio` signed in with a 500 HTML body for albums shows the `loadAlbums` sentence; the studio filter page with a 404 `selection.notFinalized` shows that code's sentence; an error visible on `/studio` changes language when the footer switch is used.
- [ ] **Step 2:** Run `npx vitest run tests/domain/error-display.test.ts` and `npm run test:e2e:i18n -- --project=chromium tests/e2e-i18n/errors.spec.ts`. Expected: FAIL.
- [ ] **Step 3:** Convert the screens. Keep analytics calls and every status-based branch (`409`, `403`, `429`, `>= 500`) as they are. In `useAlbumDownload`, `assertResponse` throws a `CodedError` built from the JSON body when it carries a known code.
- [ ] **Step 4:** Update existing E2E mocks that return only `statusMessage` and assert it on screen, by adding the `data.code` the server now sends. Do not weaken an assertion.
- [ ] **Step 5:** Run in this order, one Playwright run at a time: `npm run typecheck`, `npm test`, `npm run build`, `npm run test:e2e:i18n -- --project=chromium`, `npm run test:e2e -- --project=chromium`, `npm run test:e2e:analytics`. Expected: PASS.
- [ ] **Step 6:** Document the convention in `.agents/instructions/server-api.instructions.md` (throw `StudioOperationError` or `apiError` with a code; add the code and three translations together) and in one line under "Server and API" in `AGENTS.md`.
- [ ] **Step 7:** Commit: `feat(i18n): show translated errors instead of raw API messages`.
