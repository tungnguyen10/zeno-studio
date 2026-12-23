# Admin Link First Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Someone who quick-creates an album sees and can copy the secret management link before the customer link.

**Architecture:** Reorder the two link blocks on the create and guest-admin pages, and give each its own copy feedback. `StudioAlbumShareLink` gains an optional message and a way to show and select the full link when the clipboard is blocked.

**Tech Stack:** Nuxt 4.6.1, Vue 3.5, TypeScript, Tailwind 4 tokens, Playwright 1.64.

**Spec:** `docs/superpowers/specs/2026-12-23-note-draft-admin-link-design.md` (section "Thiết kế link quản trị"; notes have their own plan)

## Global Constraints

- New UI copy is Vietnamese, exactly as written here. No i18n work, no new dependency.
- Never say the management link is saved or safe because it was copied.
- Step 2 is never locked behind step 1.
- Keep the button names `Sao chép link quản trị` and `Sao chép link khách`, the region name `Link album vừa tạo`, and the sentence `Hãy lưu lại; hiện chưa thể lấy lại nếu mất.`
- `album_shared` fires only after the customer link is copied successfully.
- No token in logs, analytics or a new URL.

## Review Focus

1. Copying one link and then the other: each message stays by its own button. 
2. Clipboard blocked: the whole link is visible and selected, without horizontal overflow at 320 px.
3. A 150-character album title without spaces must not overflow at 320 px.
4. A successful copy after a blocked one clears the manual-copy state.
5. Keyboard and screen reader order must equal the visual order on desktop (no CSS-only reordering).

All five are covered by tests in Task 1.

---

### Task 1: Management link first, with separate copy feedback

**Files:**
- Modify: `app/components/studio/AlbumShareLink.vue`, `app/pages/create.vue`, `app/pages/guest/albums/[albumId]/index.vue`
- Modify: `docs/implementation-progress.md` (row T09, one sentence)
- Test: `tests/e2e/guest-album.spec.ts`

**Interfaces:**
- `StudioAlbumShareLink` gains optional props `message?: string` and `manual?: boolean` (default `false`). With neither set, its rendering in `AlbumShareActions.vue` is unchanged. `message` renders under the link with `role="status"`. When `manual` becomes true, the full link is shown wrapped (`break-all`) and its text is selected.

Copy, verbatim:

- Create page, step 1 heading `1. Lưu link quản trị bí mật`; body `Chỉ người có link này mới quản lý album. Hãy lưu lại; hiện chưa thể lấy lại nếu mất.`
- Create page, step 2 heading `2. Gửi link cho khách`; body `Gửi link này để khách xem, chọn và ghi chú ảnh.`
- Copied: `Đã sao chép link quản trị. Hãy dán vào nơi bạn giữ riêng.` and `Đã sao chép link khách.`
- Blocked, both: `Không sao chép được. Link đã được chọn sẵn, hãy sao chép thủ công.`
- The guest-admin page puts its management link block before the customer link block and uses `StudioAlbumShareLink` with the same messages for both. Its other messages stay as they are.

- [ ] **Step 1: Write failing E2E tests** in `guest-album.spec.ts`:
  - `shows the management link before the customer link at 360 px` (compare `boundingBox().y` at 360×740, and assert the management copy button comes first in DOM order at 1440 px)
  - `each copy button reports its own result` (copy both; both messages visible, each inside its own block)
  - `a blocked clipboard shows and selects the full link` (320 px, 150-character title without spaces; `window.getSelection()?.toString()` equals the link; `document.documentElement.scrollWidth <= 320`; then allow the clipboard, copy again, and the manual state is gone)
  - `the guest admin page shows the management link first` (after `Cấp link khách mới`)
- [ ] **Step 2:** `npm run test:e2e -- --project=chromium tests/e2e/guest-album.spec.ts`, expect the new tests to FAIL.
- [ ] **Step 3: Implement** by changing DOM order, not CSS order.
- [ ] **Step 4: Run** `npm run typecheck`, `npm test`, `npm run build`, `npm run test:e2e -- --project=chromium tests/e2e/guest-album.spec.ts tests/e2e/studio-album-share.spec.ts tests/e2e/album-workspace.spec.ts tests/e2e/studio-dashboard.spec.ts`, `npm run test:e2e:analytics`. Expect PASS.
- [ ] **Step 5: Commit** `fix(create): show the management link before the customer link`
