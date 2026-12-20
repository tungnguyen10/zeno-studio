# Bộ lọc file thống nhất — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Một bộ lọc file dùng chung cho album (studio/guest) và `/tools/file-filter`, tự nhận mọi đuôi RAW (cảnh báo đuôi lạ), và giảm số lần bấm (nhớ thư mục, kéo thả, tự so khớp, xử lý trùng tên hàng loạt, bỏ ô tick ảnh thiếu).

**Architecture:** Quy tắc thuần (nhận diện đuôi, so khớp, xử lý trùng tên, tách danh sách tên) nằm trong `shared/domain/` và có unit test. `useLocalPhotoFilter` được tổng quát cho hai chế độ `album | standalone`, tách "quét ổ đĩa" khỏi "so khớp". Một nhóm component `app/components/local-filter/` thay `AlbumLocalFilter.vue` và toàn bộ UI riêng của trang `/tools`. IndexedDB (API gốc) nhớ handle thư mục nguồn.

**Tech Stack:** Nuxt 4.6.1, Vue 3.5 `<script setup lang="ts">`, Tailwind v4 tokens, Vitest (domain), Playwright Chromium (E2E, mock `showDirectoryPicker`).

**Spec:** `docs/superpowers/specs/2026-12-20-file-filter-unified-ux-design.md`

## Global Constraints

- Không thêm dependency; IndexedDB dùng API gốc. Không đổi API server, migration, RLS.
- Không gửi tên file/đường dẫn lên server hay analytics; `reportMatch` và `file_match_completed` chỉ mang số đếm.
- Không bao giờ copy khi người dùng chưa bấm nút Copy.
- So khớp giữ nguyên: bỏ đuôi khi `matchBy: 'stem'`, `normalize('NFC')`, không phân biệt hoa thường.
- Mặc định giữ nguyên: loại file RAW, so theo tên gốc, không sidecar, không giữ cấu trúc thư mục, đích `SELECTED` trong nguồn.
- UI dùng primitive `Ui*` và token `@theme`; vùng chạm ≥ 44px (`min-h-11`); `translate="no"` cho tên file; giữ `role="status"`/`role="alert"`.
- Câu chữ cố định (dùng đúng): `RAW (mọi đuôi)`, `Dùng lại thư mục {tên}`, `Chọn thư mục khác`, `Quên thư mục này`, `Không mở lại được thư mục {tên}, hãy chọn lại.`, `Hãy thả cả thư mục chứa ảnh gốc.`, `Ưu tiên thư mục`, `Bỏ qua tất cả ảnh còn lại`, `Copy {n} file`, `Copy {n} file · bỏ qua {m} ảnh thiếu`, `Có {n} file đuôi lạ sẽ được copy như RAW: .xyz (10), .abc (2). Kiểm tra lại nếu không phải ảnh RAW.`, `bỏ qua vì đã có RAW`, chip `Cần xem / Tất cả / Khớp / Thiếu / Mơ hồ / Đuôi lạ`, `Lưu vào: {đích} · Đổi`, `Lần copy trước: …`.
- Làm trên nhánh mới `feat/file-filter-unified` tạo từ `main`; không push/merge khi chưa được yêu cầu.

## Review Focus

1. Thư mục đã nhớ bị đổi tên/xoá: `entries()` ném `NotFoundError` khi quét → phải báo `Không mở lại được thư mục…`, xoá handle, hiện lại nút chọn (test ở Task 7).
2. Đổi tùy chọn khi đã chọn file cho ảnh trùng tên: lựa chọn còn hợp lệ phải giữ, lựa chọn không còn trong ứng viên phải bỏ (test `keepValidResolutions`, Task 2).
3. Thư mục đích nằm trong nguồn và đã có file cùng tên (không có marker): file ở đó không được tính là khớp/mơ hồ (test `excludeUnderPaths`, Task 1; E2E Task 5).
4. Ở `/tools`, dán tên trong lúc đang quét: không so khớp với danh sách file dở dang; so khớp chạy khi quét xong (E2E Task 6).
5. Thả một file (không phải thư mục) hoặc thả khi đang copy: báo `Hãy thả cả thư mục chứa ảnh gốc.` / bỏ qua, không đổi nguồn (E2E Task 7).

---

### Task 0: Nhánh làm việc

- [ ] **Step 1:** `git switch -c feat/file-filter-unified main` và `git add docs/superpowers/specs/2026-12-20-file-filter-unified-ux-design.md docs/superpowers/plans/2026-12-20-file-filter-unified-ux.md && git commit -m "docs: file filter unified UX design and plan"`.

### Task 1: Nhận diện đuôi RAW và quy tắc so khớp

**Files:**
- Modify: `shared/domain/file-matching.ts`
- Test: `tests/domain/file-matching.test.ts`

**Interfaces:**
- Produces:
  - `export const KNOWN_RAW: ReadonlySet<string>`; `export const NOT_RAW: ReadonlySet<string>`; `export const BLOCKED: ReadonlySet<string>` (nhóm thực thi) — giá trị đúng như spec mục 1 + mục 9.
  - `export type ExtensionKind = 'jpeg' | 'known-raw' | 'unknown' | 'not-raw' | 'blocked'`; `export function classifyFile(name: string): ExtensionKind` (file không đuôi, tên bắt đầu `.`/`._`, `thumbs.db`, `desktop.ini` → `'not-raw'`).
  - `PhotoMatchResult` thêm: `matched[i].unknownExtension?: boolean`, `ambiguous[i].unknownExtension?: boolean`, và `skippedUnknown: Array<{ photoId: string; requested: string; file: LocalFile }>`.
  - `export function unknownExtensionSummary(result: PhotoMatchResult): Array<{ extension: string; copied: number; skipped: number }>` — sắp theo `copied + skipped` giảm dần rồi theo `extension`.
  - `export function excludeUnderPaths<T extends LocalFile>(files: T[], paths: string[]): T[]` — bỏ file có `path` nằm dưới bất kỳ path nào (so sánh NFC + lowercase, theo ranh giới `/`).
  - `matchLocalFiles` giữ nguyên chữ ký (tests dùng).

- [ ] **Step 1: Viết test thất bại** (thêm vào `describe('local file matching')`):

```ts
it('matches any RAW extension and flags unknown ones', () => {
  for (const name of ['A.raw', 'A.RWL', 'A.3fr']) expect(matchLocalPhotos([{ photoId: 'a', filename: 'A.JPG' }], [local(name)], { matchBy: 'stem', fileType: 'raw' }).matched).toHaveLength(1)
  const odd = matchLocalPhotos([{ photoId: 'a', filename: 'A.JPG' }], [local('A.zzz')], { matchBy: 'stem', fileType: 'raw' })
  expect(odd.matched[0]).toMatchObject({ unknownExtension: true })
})
it('never treats non-RAW files with the same stem as RAW', () => {
  const files = ['A.MOV', 'A.xmp', 'A.tif', 'A.txt', 'A.exe', 'A.wav', 'A.hif', 'A.aae', 'A.zip', 'A'].map(n => local(n)).concat(local('._A.CR3'))
  expect(matchLocalFiles(['A.JPG'], files, { matchBy: 'stem', fileType: 'raw' }).missing).toEqual(['A.JPG'])
})
it('skips unknown extensions when the photo already has a known RAW', () => {
  const result = matchLocalPhotos([{ photoId: 'a', filename: 'A.JPG' }], [local('A.CR3'), local('A.DNG'), local('A.xyz')], { matchBy: 'stem', fileType: 'raw' })
  expect(result.matched.map(item => item.file.name)).toEqual(['A.CR3', 'A.DNG'])
  expect(result.skippedUnknown.map(item => item.file.name)).toEqual(['A.xyz'])
  expect(unknownExtensionSummary(result)).toEqual([{ extension: 'xyz', copied: 0, skipped: 1 }])
})
it('lets Custom match any typed extension except executables', () => {
  expect(matchLocalFiles(['A.JPG'], [local('A.raw')], { matchBy: 'stem', fileType: 'custom', customExtensions: ['.raw'] }).matched).toHaveLength(1)
})
it('drops files under excluded destination paths', () => {
  const files = [local('A.CR3', 'A.CR3'), local('A.CR3', 'KhachA/DaLoc/A.CR3'), local('B.CR3', 'KhachA/DaLocX/B.CR3')]
  expect(excludeUnderPaths(files, ['khacha/daloc']).map(file => file.path)).toEqual(['A.CR3', 'KhachA/DaLocX/B.CR3'])
})
```
Các test cũ (gồm "does not allow executable files through Custom", "ignores unrelated extensions") giữ nguyên.

- [ ] **Step 2:** `npx vitest run tests/domain/file-matching.test.ts` → FAIL (`unknownExtensionSummary`/`excludeUnderPaths` chưa có, `.raw` missing).
- [ ] **Step 3: Cài đặt.** `allowed()` dựa trên `classifyFile`: `raw` nhận `known-raw | unknown`; `all` nhận thêm `jpeg`; `jpeg` chỉ `jpeg`; `custom` nhận đuôi trong `customExtensions` miễn `classifyFile !== 'blocked'`. Sau khi gom theo đuôi cho mỗi ảnh: nếu ảnh có ít nhất một nhóm `known-raw` (matched hoặc ambiguous), mọi nhóm `unknown` của ảnh đó (mọi file trong nhóm) chuyển vào `skippedUnknown`; ngược lại nhóm `unknown` vẫn vào `matched`/`ambiguous` với `unknownExtension: true`. Quy tắc bỏ qua chỉ áp cho `fileType` `raw` và `all`.
- [ ] **Step 4:** `npx vitest run tests/domain/file-matching.test.ts` → PASS; `npm run typecheck` → chỉ lỗi ở nơi dùng `PhotoMatchResult` cũ nếu có (sửa bằng `skippedUnknown: []` khi cần).
- [ ] **Step 5:** Commit `feat(filter): detect any RAW extension, warn and skip unknown ones`.

### Task 2: Xử lý trùng tên hàng loạt

**Files:**
- Create: `shared/domain/ambiguous-resolution.ts`
- Test: `tests/domain/ambiguous-resolution.test.ts`

**Interfaces:**
- Consumes: `PhotoMatchResult['ambiguous']` (Task 1).
- Produces (khoá resolution giữ dạng hiện có `${photoId}:${extension}`, giá trị là `path` hoặc `'__skip__'`):
  - `export function resolutionKey(item: { photoId: string; extension: string }): string`
  - `export function ambiguousFolderOptions(ambiguous: Ambiguous[]): Array<{ folder: string; resolves: number }>` — `folder` là thư mục cha trực tiếp của từng ứng viên (`''` cho file ở gốc); `resolves` = số mục có đúng một ứng viên nằm trong folder (kể cả thư mục con; `''` chỉ khớp file không có `/`); bỏ folder có `resolves === 0`; sắp `resolves` giảm dần rồi theo `folder`.
  - `export function resolveAmbiguousByFolder(ambiguous: Ambiguous[], folder: string, current: Record<string, string>): Record<string, string>` — chỉ gán mục chưa có trong `current`.
  - `export function skipRemaining(ambiguous: Ambiguous[], current: Record<string, string>): Record<string, string>`
  - `export function keepValidResolutions(ambiguous: Ambiguous[], current: Record<string, string>): Record<string, string>` — giữ khoá còn tồn tại mà giá trị là `'__skip__'` hoặc một path vẫn nằm trong ứng viên.

- [ ] **Step 1: Viết test thất bại**

```ts
const amb = (photoId: string, ...paths: string[]) => ({ photoId, requested: `${photoId}.JPG`, extension: 'cr3', files: paths.map(path => ({ name: path.split('/').at(-1)!, path })) })
const list = [amb('a', 'Ngay1/a.CR3', 'Backup/a.CR3'), amb('b', 'Ngay1/b.CR3', 'Backup/b.CR3'), amb('c', 'Ngay1/x/c.CR3', 'Ngay1/c.CR3')]
it('ranks folders by how many photos they resolve', () => {
  expect(ambiguousFolderOptions(list)).toEqual([{ folder: 'Backup', resolves: 2 }, { folder: 'Ngay1', resolves: 2 }, { folder: 'Ngay1/x', resolves: 1 }])
})
it('resolves every photo with exactly one candidate in the folder and keeps manual picks', () => {
  expect(resolveAmbiguousByFolder(list, 'Backup', { 'a:cr3': 'Ngay1/a.CR3' })).toEqual({ 'a:cr3': 'Ngay1/a.CR3', 'b:cr3': 'Backup/b.CR3' })
})
it('skips the rest and drops stale picks', () => {
  expect(skipRemaining(list, { 'a:cr3': 'Backup/a.CR3' })).toEqual({ 'a:cr3': 'Backup/a.CR3', 'b:cr3': '__skip__', 'c:cr3': '__skip__' })
  expect(keepValidResolutions(list.slice(0, 1), { 'a:cr3': 'Gone/a.CR3', 'b:cr3': 'Backup/b.CR3' })).toEqual({})
})
```
(`Ngay1` giải quyết `a`,`b` nhưng không giải quyết `c` vì cả hai ứng viên của `c` đều nằm dưới `Ngay1`.)

- [ ] **Step 2:** `npx vitest run tests/domain/ambiguous-resolution.test.ts` → FAIL (module chưa có).
- [ ] **Step 3:** Cài đặt các hàm theo Interfaces.
- [ ] **Step 4:** Chạy lại → PASS.
- [ ] **Step 5:** Commit `feat(filter): bulk-resolve ambiguous matches by folder`.

### Task 3: Danh sách tên dán vào và báo cáo

**Files:**
- Create: `shared/domain/requested-names.ts`
- Modify: `shared/domain/local-filter-reports.ts`, `app/services/local-filter/reportExporter.ts`
- Test: `tests/domain/requested-names.test.ts`, `tests/domain/local-filter-reports.test.ts`

**Interfaces:**
- Produces:
  - `export function parseRequestedNames(text: string): { names: string[]; duplicateCount: number; items: FilterManifestItem[] }` — tách theo `/[\r\n\t,;]+/`, trim, bỏ rỗng, bỏ trùng theo NFC+lowercase (giữ lần đầu); `items[i] = { photoId: String(i), originalFilename: names[i], notes: [] }`.
  - `buildFilterReports` không đổi chữ ký; mục `status: 'skipped'` với `reason: 'bỏ qua vì đã có RAW'` xuất hiện trong `report` như mọi dòng khác.
  - `writeFilterReports(destination, version: number, reports, kinds: Array<'notes' | 'report'> = ['notes', 'report']): Promise<string[]>`.

- [ ] **Step 1: Test thất bại**

```ts
it('splits pasted names and drops duplicates case-insensitively', () => {
  expect(parseRequestedNames('A.JPG\nb.jpg; B.JPG,\tC.JPG\n\n')).toEqual({ names: ['A.JPG', 'b.jpg', 'C.JPG'], duplicateCount: 1, items: [
    { photoId: '0', originalFilename: 'A.JPG', notes: [] }, { photoId: '1', originalFilename: 'b.jpg', notes: [] }, { photoId: '2', originalFilename: 'C.JPG', notes: [] }] })
})
```
và trong `local-filter-reports.test.ts`: một entry `{ status: 'skipped', reason: 'bỏ qua vì đã có RAW', sourcePath: 'raw/A.xyz' }` → `report` chứa `raw/A.xyz,,skipped,bỏ qua vì đã có RAW`.
- [ ] **Step 2:** `npx vitest run tests/domain/requested-names.test.ts tests/domain/local-filter-reports.test.ts` → FAIL.
- [ ] **Step 3:** Cài đặt; thêm tham số `kinds` cho `writeFilterReports`.
- [ ] **Step 4:** Chạy lại → PASS.
- [ ] **Step 5:** Commit `feat(filter): parse pasted names and report skipped unknown files`.

### Task 4: Composable hai chế độ, tách quét khỏi so khớp

**Files:**
- Modify: `app/composables/useLocalPhotoFilter.ts`

**Interfaces:**
- Consumes: Task 1–3.
- Produces:
  ```ts
  export interface LocalFilterOptions {
    mode: 'album' | 'standalone'
    manifest: MaybeRefOrGetter<FilterManifest>   // standalone: { cycle: 0, albumId: '', selectionVersionId: '', versionNumber: 0, finalizedAt: '', items }
    storageKey: string                           // 'album:<albumId>' | 'standalone' (dùng ở Task 7)
    reportMatch?: (counts: FileMatchCounts) => Promise<void>
  }
  export function useLocalPhotoFilter(options: LocalFilterOptions): LocalFilterJob
  ```
  `LocalFilterJob` = các thành viên đang trả về, trừ `missingConfirmed`, cộng thêm: `skippedUnknown: ComputedRef<PhotoMatchResult['skippedUnknown']>`, `unknownSummary: ComputedRef<ReturnType<typeof unknownExtensionSummary>>`, `folderOptions: ComputedRef<Array<{ folder: string; resolves: number }>>`, `resolveByFolder(folder: string): void`, `skipRemainingAmbiguous(): void`, `previousCopy: Ref<{ copied: number; skipped: number; failed: number; cancelled: number; reports: { notes: string; report: string } } | null>`, `indexedCount: ComputedRef<number>`.

Hành vi (mỗi điểm khớp một mục của spec):
- `scan()` chỉ đọc đĩa; `scanDirectory` không còn nhận `excludedPaths` của đích (vẫn bỏ `selected` và thư mục có marker). Sau khi quét đặt `pendingReport = true` rồi gọi `rematch()`.
- `rematch()` thuần trên `indexed`: lọc `excludeUnderPaths(indexed, destinationExclusions())`, gọi `matchLocalPhotos`, `resolutions = keepValidResolutions(...)`, `existingPaths = await inspectExisting()`. Nếu `items.length === 0` thì `preview = null` và phase `setup` (giữ `indexed`). Nếu `pendingReport` và có items: gửi `file_match_completed` (context theo `mode`; album giữ các trường hiện có) và `reportMatch` (chỉ album), rồi `pendingReport = false`. `matched_count` = số `matched` (không tính `skippedUnknown`).
- `watch([() => toValue(manifest).items, fileType, matchBy, customExtensions, destinationMode, relativePath, externalDestination], rematch)` — không gọi `scan`. `includeSidecar`/`preserveFolders` chỉ làm `planned` thay đổi (đã computed) và `refreshConflicts`. Không chạy khi `phase === 'copying'` hoặc `'scanning'` (rematch chạy ở cuối scan).
- Khi `phase === 'result'` mà rematch chạy: lưu `previousCopy` (counts + `reports` hiện tại) trước khi đổi sang `preview`, xoá `lastPlan` (ẩn "Thử lại").
- Bỏ `missingConfirmed`; `runCopy` không còn chặn vì ảnh thiếu.
- `reportEntries()` thêm các `skippedUnknown` với `status: 'skipped'`, `reason: 'bỏ qua vì đã có RAW'`.
- `writeReports`: standalone gọi `writeFilterReports(dest, 0, reports, ['report'])`.

- [ ] **Step 1:** Cập nhật chữ ký và hành vi như trên; sửa `AlbumLocalFilter.vue` tạm thời để gọi `useLocalPhotoFilter({ mode: 'album', manifest: props.manifest, storageKey: \`album:${props.manifest.albumId}\`, reportMatch: props.reportMatch })` và bỏ checkbox ảnh thiếu.
- [ ] **Step 2:** `npm run typecheck` → PASS; `npx vitest run` → PASS.
- [ ] **Step 3:** `npm run test:e2e -- --project=chromium tests/e2e/album-local-filter.spec.ts` → test "invalidates preview when the destination changes…" có thể cần sửa: đổi đích giờ không xoá preview mà so khớp lại; sửa kỳ vọng cho đúng hành vi mới, không nới assertion khác. Kỳ vọng PASS.
- [ ] **Step 4:** Commit `refactor(filter): two-mode composable with scan/match split`.

### Task 5: Component chung và trang album

**Files:**
- Create: `app/components/local-filter/Panel.vue` (`<LocalFilterPanel>`), `SourceStep.vue`, `Destination.vue`, `PreviewList.vue`, `ActionBar.vue` (cùng thư mục; tên con do người làm chỉnh được)
- Delete: `app/components/album/AlbumLocalFilter.vue`
- Modify: `app/pages/studio/albums/[albumId]/filter.vue`, `app/pages/guest/albums/[albumId]/filter.vue`
- Test: `tests/e2e/album-local-filter.spec.ts`, `tests/e2e/album-filter-fallback.spec.ts`

**Interfaces:**
- `LocalFilterPanel` props: `{ mode: 'album' | 'standalone'; manifest?: FilterManifest; reportMatch?: (counts: FileMatchCounts) => Promise<void>; storageKey: string }` (`manifest` bắt buộc khi `album`).
- Trang album: `<LocalFilterPanel mode="album" :manifest="manifest" :report-match="reportMatch" :storage-key="\`album:${albumId}\`" />`.

Nội dung UI (spec mục 7–8): bước "Chọn thư mục ảnh gốc" (nút chính `Chọn thư mục ảnh gốc`, nút phụ `Nguồn chỉ đọc`, tên thư mục + nút nhỏ `Quét lại`); dòng `Lưu vào: {destinationLabel} · Đổi` mở các lựa chọn đích hiện có; "Tùy chọn nâng cao" gập, option loại file `RAW (mọi đuôi)`; danh sách xem trước với chip mặc định `Cần xem` khi có thiếu/mơ hồ/đuôi lạ (ngược lại `Tất cả`), chip `Đuôi lạ`, nhãn "đuôi lạ" trên dòng; khi có mơ hồ: `UiSelect` `Ưu tiên thư mục` (option `${folder || '(thư mục gốc)'} (${resolves} ảnh)`) và nút `Bỏ qua tất cả ảnh còn lại`; `UiNotice tone="warn"` đuôi lạ theo câu chữ cố định (liệt kê `copied`, thêm dòng `… bỏ qua vì đã có RAW` cho `skipped`); danh sách ảnh thiếu + nút `Copy danh sách`; `ActionBar` dính đáy (`sticky bottom-0`) chứa tóm tắt, nút `Copy {n} file` / `Copy {n} file · bỏ qua {m} ảnh thiếu`, lý do chặn, tiến độ + `Dừng`, kết quả + `Thử lại file lỗi/chưa chạy`, và dòng `Lần copy trước: …` khi có `previousCopy`. Album vẫn có sidebar "Danh sách đã chốt" và phần dự phòng khi trình duyệt không hỗ trợ (giữ nguyên nút tải TXT/CSV).

- [ ] **Step 1: Cập nhật E2E trước** trong `album-local-filter.spec.ts`: thay `'Chọn RAW'` → `'Chọn thư mục ảnh gốc'`, `'Xác nhận copy 1 file'` → `'Copy 1 file'`; thêm test:

```ts
test('copies without a missing-photo checkbox and labels the skip', async ({ page }) => {
  // manifest có thêm { photoId: 'b', originalFilename: 'B.JPG', notes: [] } (route riêng trong test)
  await page.getByRole('button', { name: 'Chọn thư mục ảnh gốc' }).click()
  await expect(page.getByRole('checkbox', { name: /ảnh thiếu/ })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Copy 1 file · bỏ qua 1 ảnh thiếu' })).toBeEnabled()
})
test('warns about unknown extensions and skips them next to a known RAW', async ({ page }) => {
  // nguồn chứa A.CR3, A.xyz, và manifest thêm C.JPG với C.zzz
  await expect(page.getByText('Có 1 file đuôi lạ sẽ được copy như RAW: .zzz (1). Kiểm tra lại nếu không phải ảnh RAW.')).toBeVisible()
  await expect(page.getByText(/bỏ qua vì đã có RAW/)).toBeVisible()
})
test('resolves duplicates for a whole folder in one choice', async ({ page }) => {
  // nguồn: Ngay1/A.CR3, Backup/A.CR3, Ngay1/B.CR3, Backup/B.CR3; manifest A.JPG, B.JPG
  await page.getByRole('combobox', { name: 'Ưu tiên thư mục' }).click()
  await page.getByRole('option', { name: 'Backup (2 ảnh)' }).click()
  await expect(page.getByRole('button', { name: 'Copy 2 file' })).toBeEnabled()
})
test('changing options re-matches without reading the disk again', async ({ page }) => {
  // đếm số lần entries() của nguồn được gọi qua window.__entriesCalls
  await page.getByRole('button', { name: 'Chọn thư mục ảnh gốc' }).click()
  await page.getByText('Tùy chọn nâng cao').click()
  await page.getByRole('combobox', { name: 'Loại file' }).click()
  await page.getByRole('option', { name: 'RAW + JPEG' }).click()
  expect(await page.evaluate(() => (window as unknown as { __entriesCalls: number }).__entriesCalls)).toBe(1)
})
test('ignores old copies in a relative destination without a marker', async ({ page }) => { /* nguồn có KhachA/DaLoc/A.CR3; chọn Path con KhachA/DaLoc; kỳ vọng 1 ảnh khớp, 0 mơ hồ */ })
```
Mock nguồn dùng cấu trúc `folder()` sẵn có trong file; mở rộng mock để nhận cây thư mục và đếm `entries()`.
- [ ] **Step 2:** `npm run test:e2e -- --project=chromium tests/e2e/album-local-filter.spec.ts tests/e2e/album-filter-fallback.spec.ts` → FAIL (UI chưa có).
- [ ] **Step 3:** Tạo các component, chuyển trang album sang `LocalFilterPanel`, xoá `AlbumLocalFilter.vue`.
- [ ] **Step 4:** Chạy lại hai spec + `tests/e2e/results-filter-link.spec.ts` + test analytics album (`npx playwright test --config=playwright.analytics.config.ts -g "album"` hoặc lệnh `npm run test:e2e:analytics` với `-g`) → PASS. Trong `tests/e2e/analytics.spec.ts` đổi nhãn nút `'Chọn RAW'` → `'Chọn thư mục ảnh gốc'`.
- [ ] **Step 5:** Commit `feat(filter): shared filter panel with bulk resolve, unknown-extension notice and sticky actions`.

### Task 6: Trang `/tools/file-filter` dùng luồng chung

**Files:**
- Modify: `app/pages/tools/file-filter.vue` (chỉ còn header/footer/SEO/hướng dẫn + `<LocalFilterPanel mode="standalone" storage-key="standalone" />`)
- Modify: `app/components/local-filter/Panel.vue` (bước dán tên khi `standalone`)
- Delete: `shared/domain/file-copy.ts`, `shared/domain/file-report.ts`, `tests/domain/file-copy.test.ts`, `tests/domain/file-report.test.ts`; đoạn `?from=results`/`sessionStorage['zeno-filter-filenames']`
- Test: `tests/e2e/file-filter.spec.ts`, `tests/e2e/analytics.spec.ts`

**Interfaces:**
- Consumes: `parseRequestedNames` (Task 3), `LocalFilterPanel` (Task 5).
- Trong `Panel.vue` chế độ `standalone`: `UiTextarea` nhãn `Tên file cần tìm`, gợi ý số tên/tên lặp như hiện tại; manifest = getter trên kết quả `parseRequestedNames` của text đã debounce 300ms; xuất `SELECTION_REPORT.csv` duy nhất; nút tải báo cáo `Tải báo cáo CSV`.

- [ ] **Step 1: Viết lại E2E** `file-filter.spec.ts`:
  - test 1: heading `Lọc file theo danh sách ảnh`, `Tên file cần tìm`, nút `Chọn thư mục ảnh gốc`, chữ `Chỉ copy, không xóa file nguồn`; **không** có nút `Xem kết quả so khớp`.
  - test 2 (mock nguồn A.CR3, set-1/B.CR3, set-2/B.CR3; picker trả nguồn có `getDirectoryHandle` tạo `SELECTED`): dán `A.JPG\nB.JPG\nC.JPG`, bấm `Chọn thư mục ảnh gốc` → thấy `C.JPG` trong nhóm thiếu mà không bấm thêm nút nào; chọn `set-1/B.CR3` cho `B.JPG`; bấm `Copy 2 file · bỏ qua 1 ảnh thiếu` → thấy `Đã copy 2 file; bỏ qua 0; lỗi 0.`
  - test 3 (Review Focus 4): picker trả nguồn có `entries()` chờ `window.__releaseScan`; bấm chọn thư mục, dán tên trong lúc quét, gọi release → kết quả đúng 1 khớp, không có trạng thái trung gian sai (`expect(page.getByText('Không tìm thấy')).toHaveCount(0)` trước release).
  - `analytics.spec.ts` (standalone): bỏ bấm `Xem kết quả so khớp`; dán tên rồi chọn thư mục → đúng 1 sự kiện; đổi danh sách tên → vẫn 1 sự kiện (`toHaveLength(1)`), thay cho kỳ vọng cũ `toHaveLength(2)`.
- [ ] **Step 2:** `npm run test:e2e -- --project=chromium tests/e2e/file-filter.spec.ts` → FAIL.
- [ ] **Step 3:** Cài đặt; xoá module/test cũ và code chết.
- [ ] **Step 4:** `npm run typecheck && npx vitest run && npm run test:e2e -- --project=chromium tests/e2e/file-filter.spec.ts && npm run test:e2e:analytics` → PASS.
- [ ] **Step 5:** Commit `feat(filter): run the standalone tool on the shared filter flow`.

### Task 7: Nhớ thư mục và kéo thả

**Files:**
- Create: `app/services/local-filter/rememberedSource.ts`
- Modify: `app/composables/useLocalPhotoFilter.ts`, `app/components/local-filter/SourceStep.vue`
- Test: `tests/e2e/album-local-filter.spec.ts` (thêm), `tests/e2e/file-filter.spec.ts` (thêm)

**Interfaces:**
- `rememberedSource.ts` (IndexedDB `zeno-local-filter`, object store `sources`, key = `storageKey`):
  ```ts
  export interface RememberedSource { handle: FileSystemDirectoryHandle; mode: 'read' | 'readwrite' }
  export function loadRememberedSource(key: string): Promise<RememberedSource | null>   // lỗi IndexedDB → null
  export function saveRememberedSource(key: string, value: RememberedSource): Promise<void>
  export function forgetRememberedSource(key: string): Promise<void>
  ```
- Composable thêm: `remembered: ShallowRef<RememberedSource | null>` (nạp ở `onMounted`), `reuseSource(): Promise<void>` (gọi `handle.requestPermission({ mode })` ngay trong cú bấm; `'granted'` → đặt nguồn + `scan()`; khác → message `Không mở lại được thư mục {tên}, hãy chọn lại.` + forget), `forgetSource(): Promise<void>`, `useDroppedHandle(handle: FileSystemHandle): Promise<void>` (không phải thư mục → message `Hãy thả cả thư mục chứa ảnh gốc.`; đang `copying` → bỏ qua; ngược lại xin quyền theo `sourceReadOnly ? 'read' : 'readwrite'`, rồi như chọn thư mục). Mỗi lần chọn/thả thành công → `saveRememberedSource`. `scan()` gặp `NotFoundError` ở thư mục gốc khi nguồn đến từ `remembered` → cùng message + forget + `source = null`.
- UI: khi có `remembered` và chưa có nguồn: nút chính `Dùng lại thư mục {tên}`, link `Chọn thư mục khác`; khi đang dùng thư mục đã nhớ: link `Quên thư mục này`. Vùng thả chỉ render khi `'getAsFileSystemHandle' in DataTransferItem.prototype`.

- [ ] **Step 1: E2E thất bại.** Handle mock (có hàm) không lưu được vào IndexedDB thật, nên `addInitScript` cài một shim `window.indexedDB` tối giản đúng phần API mà `rememberedSource.ts` dùng (`open` → `onupgradeneeded/onsuccess`, `transaction(...).objectStore('sources').get/put/delete` trả request có `onsuccess`/`result`). Shim lưu `{ name, mode }` vào `sessionStorage` (sống qua `page.reload`) và khi `get` thì trả lại `{ handle: window.__handles[name], mode }`; init script dựng lại `window.__handles` mỗi lần tải trang. Kịch bản:
  - `remembers the folder and reuses it with one click`: chọn thư mục → reload → bấm `Dùng lại thư mục RAW` → thấy kết quả so khớp; picker chỉ được gọi 1 lần.
  - `falls back when the remembered folder is gone` (Review Focus 1): handle mock có `requestPermission` → `'granted'` nhưng `entries()` ném `NotFoundError` → thấy `Không mở lại được thư mục RAW, hãy chọn lại.` và nút `Chọn thư mục ảnh gốc`.
  - `asks for a folder when a file is dropped` (Review Focus 5): `dispatchEvent` drop với `DataTransfer` mock có item `getAsFileSystemHandle` trả `{ kind: 'file' }` → thấy `Hãy thả cả thư mục chứa ảnh gốc.`
  - `uses a dropped folder as source`: item trả handle thư mục mock → thấy kết quả so khớp.
- [ ] **Step 2:** Chạy các test mới → FAIL.
- [ ] **Step 3:** Cài đặt service, composable, UI.
- [ ] **Step 4:** `npm run test:e2e -- --project=chromium tests/e2e/album-local-filter.spec.ts tests/e2e/file-filter.spec.ts` → PASS.
- [ ] **Step 5:** Commit `feat(filter): remember the source folder and accept dropped folders`.

### Task 8: Tài liệu và kiểm tra toàn bộ

**Files:**
- Modify: `AGENTS.md` (repo map: `app/components/local-filter/`, bỏ `AlbumLocalFilter`), `docs/implementation-progress.md` (dòng trạng thái bộ lọc), `.agents/instructions/ui.instructions.md` nếu nhắc tới `AlbumLocalFilter`.

- [ ] **Step 1:** Cập nhật tài liệu theo code thực tế (`grep -rn "AlbumLocalFilter\|file-report\|file-copy" AGENTS.md docs .agents` → 0 kết quả lỗi thời).
- [ ] **Step 2:** `npm run typecheck && npm test && npm run build && npm run test:e2e -- --project=chromium && npm run test:e2e:analytics` → tất cả PASS (ghi số test).
- [ ] **Step 3:** Commit `docs: describe the unified file filter`.
