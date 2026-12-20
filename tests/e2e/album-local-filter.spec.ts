import { expect, test, type Page } from '@playwright/test'

const albumId = '11111111-1111-4111-8111-111111111111'
const studioId = '22222222-2222-4222-8222-222222222222'
const versionId = '33333333-3333-4333-8333-333333333333'

test.beforeEach(async ({ page }) => {
  await page.route(`**/api/studio/${studioId}/albums/${albumId}/selections/${versionId}/filter-manifest`, route => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify({ albumId, selectionVersionId: versionId, versionNumber: 2, finalizedAt: '2026-10-17T00:00:00Z', items: [{ photoId: 'a', originalFilename: 'A.JPG', notes: [{ text: 'Chỉnh sáng' }] }] }),
  }))
  await page.addInitScript(() => {
    const created: string[] = []
    const fileData = new Map<string, Uint8Array[]>()
    const folder = (name: string, prefix = '') => ({
      kind: 'directory', name,
      async *entries() { for (const key of fileData.keys()) if (!key.includes('/') && prefix === 'SELECTED') yield [key, { kind: 'file', name: key }] },
      async getDirectoryHandle(child: string, options?: { create?: boolean }) {
        if (child !== 'SELECTED' && child !== 'KhachA' && child !== 'DaLoc') throw new DOMException('missing', 'NotFoundError')
        if (options?.create) created.push(`${prefix}/${child}`)
        else throw new DOMException('missing', 'NotFoundError')
        return folder(child, child)
      },
      async getFileHandle(filename: string, options?: { create?: boolean }) {
        if (!options?.create && !fileData.has(filename)) throw new DOMException('missing', 'NotFoundError')
        if (options?.create) fileData.set(filename, [])
        return {
          async isSameEntry() { return false },
          async createWritable() { return new WritableStream<Uint8Array | string>({ write(chunk) { fileData.get(filename)!.push(typeof chunk === 'string' ? new TextEncoder().encode(chunk) : chunk) } }) },
          async getFile() { return new File(fileData.get(filename) ?? [], filename) },
        }
      },
      async isSameEntry() { return false },
      async resolve() { return null },
    })
    const raw = {
      ...folder('RAW'),
      async *entries() { yield ['A.CR3', { kind: 'file', name: 'A.CR3', async getFile() { return new File(['raw bytes'], 'A.CR3') }, async isSameEntry() { return false } }] },
    }
    const external = folder('OTHER')
    let pickerCount = 0
    Object.defineProperty(window, 'showDirectoryPicker', { configurable: true, value: async () => ++pickerCount === 1 ? raw : external })
    Object.assign(window, { __created: created, __fileData: fileData })
  })
})

const filterUrl = `/studio/albums/${albumId}/filter?studio=${studioId}&version=${versionId}`

async function mockManifest(page: Page, filenames: string[]) {
  await page.route(`**/api/studio/${studioId}/albums/${albumId}/selections/${versionId}/filter-manifest`, route => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify({ albumId, selectionVersionId: versionId, versionNumber: 2, finalizedAt: '2026-10-17T00:00:00Z', items: filenames.map((name, index) => ({ photoId: String(index), originalFilename: name, notes: [] })) }),
  }))
}

// A read-only source tree built from file paths; counts how often the root folder is listed.
async function mockSourceTree(page: Page, paths: string[]) {
  await page.addInitScript(paths => {
    let calls = 0
    const notFound = () => new DOMException('missing', 'NotFoundError')
    const directory = (name: string, prefix: string): Record<string, unknown> => ({
      kind: 'directory', name,
      async *entries() {
        if (!prefix) calls++
        Object.assign(window, { __entriesCalls: calls })
        const base = prefix ? `${prefix}/` : ''
        const folders = new Set<string>()
        for (const path of paths) {
          if (!path.startsWith(base)) continue
          const [head, ...rest] = path.slice(base.length).split('/')
          if (rest.length) { if (!folders.has(head!)) { folders.add(head!); yield [head, directory(head!, `${base}${head}`)] } }
          else yield [head, { kind: 'file', name: head, async getFile() { return new File(['raw'], head!) } }]
        }
      },
      async getDirectoryHandle(child: string) {
        const path = prefix ? `${prefix}/${child}` : child
        if (paths.some(item => item.startsWith(`${path}/`))) return directory(child, path)
        throw notFound()
      },
      async getFileHandle() { throw notFound() },
      async isSameEntry(other: unknown) { return other === this },
      async resolve() { return null },
    })
    const root = directory('RAW', '')
    Object.assign(window, { __entriesCalls: 0 })
    Object.defineProperty(window, 'showDirectoryPicker', { configurable: true, value: async () => root })
  }, paths)
}

test('creates SELECTED only after confirmation and writes copy plus reports', async ({ page }) => {
  await page.goto(`/studio/albums/${albumId}/filter?studio=${studioId}&version=${versionId}`)
  await page.getByRole('button', { name: 'Chọn thư mục ảnh gốc', exact: true }).click()
  await expect(page.getByText('1 ảnh khớp')).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { __created: string[] }).__created)).toEqual([])
  await page.getByRole('button', { name: 'Copy 1 file' }).click()
  await expect(page.getByText('Hoàn tất 1')).toBeVisible()
  await expect(page.getByText('Báo cáo trong đích:')).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { __created: string[] }).__created)).toContain('/SELECTED')
  expect(await page.evaluate(() => [...(window as unknown as { __fileData: Map<string, Uint8Array[]> }).__fileData.keys()])).toEqual(expect.arrayContaining(['A.CR3', 'RETOUCH_NOTES.csv', 'SELECTION_REPORT.csv']))
})

test('normalizes a relative folder and keeps preview read only', async ({ page }) => {
  await page.goto(`/studio/albums/${albumId}/filter?studio=${studioId}&version=${versionId}`)
  await page.getByRole('button', { name: 'Đổi', exact: true }).click()
  await page.getByLabel('Path con trong RAW').check()
  await expect(page.getByRole('button', { name: 'Thu gọn', exact: true })).toHaveCount(0)
  await page.getByLabel('Path tương đối').fill('KhachA\\DaLoc')
  await page.getByRole('button', { name: 'Chọn thư mục ảnh gốc', exact: true }).click()
  await expect(page.getByText('RAW/KhachA/DaLoc', { exact: true })).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { __created: string[] }).__created)).toEqual([])
  await page.getByRole('button', { name: 'Copy 1 file' }).click()
  await expect(page.getByText('Hoàn tất 1')).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { __created: string[] }).__created)).toEqual(['/KhachA', 'KhachA/DaLoc'])
})

test('re-matches without rescanning when the destination changes, then copies into a picked folder', async ({ page }) => {
  await page.goto(`/studio/albums/${albumId}/filter?studio=${studioId}&version=${versionId}`)
  await page.getByRole('button', { name: 'Chọn thư mục ảnh gốc', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Copy 1 file' })).toBeVisible()
  await page.getByRole('button', { name: 'Đổi', exact: true }).click()
  await page.getByLabel('Path con trong RAW').check()
  await expect(page.getByText('RAW/KhachA/DaLoc', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Copy 1 file' })).toBeEnabled()
  await page.getByLabel('Thư mục khác').check()
  await expect(page.getByRole('button', { name: 'Copy 1 file' })).toBeDisabled()
  await page.getByRole('button', { name: 'Chọn thư mục đích khác' }).click()
  await expect(page.getByText('Lưu vào: OTHER')).toBeVisible()
  await page.getByRole('button', { name: 'Copy 1 file' }).click()
  await expect(page.getByText('Hoàn tất 1')).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { __created: string[] }).__created)).toEqual([])
})

test('drops the previous source preview when a new source scan is stopped', async ({ page }) => {
  await page.addInitScript(() => {
    const original = (window as unknown as { showDirectoryPicker: () => Promise<unknown> }).showDirectoryPicker
    let release: () => void = () => {}
    const gate = new Promise<void>(resolve => { release = resolve })
    const other = {
      kind: 'directory', name: 'RAW-B',
      async *entries() { await gate; yield ['B.CR3', { kind: 'file', name: 'B.CR3', async getFile() { return new File(['b'], 'B.CR3') } }] },
      async getDirectoryHandle() { throw new DOMException('missing', 'NotFoundError') },
      async isSameEntry() { return false },
    }
    let calls = 0
    Object.defineProperty(window, 'showDirectoryPicker', { configurable: true, value: async () => ++calls === 1 ? original() : other })
    Object.assign(window, { __releaseScan: release })
  })
  await page.goto(`/studio/albums/${albumId}/filter?studio=${studioId}&version=${versionId}`)
  await page.getByRole('button', { name: 'Chọn thư mục ảnh gốc', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Copy 1 file' })).toBeEnabled()
  await page.getByRole('button', { name: 'Chọn thư mục ảnh gốc', exact: true }).click()
  await page.getByRole('button', { name: 'Dừng quét', exact: true }).click()
  await page.evaluate(() => (window as unknown as { __releaseScan(): void }).__releaseScan())
  await expect(page.getByText('Đã dừng quét.')).toBeVisible()
  await expect(page.getByRole('button', { name: /^Copy \d+ file/ })).toHaveCount(0)
  await expect(page.getByText('A.CR3')).toHaveCount(0)
})

test('requires another destination when RAW is read only', async ({ page }) => {
  await page.goto(`/studio/albums/${albumId}/filter?studio=${studioId}&version=${versionId}`)
  await page.getByRole('button', { name: 'Nguồn chỉ đọc' }).click()
  await expect(page.getByRole('button', { name: 'Copy 1 file' })).toBeDisabled()
  await page.getByRole('button', { name: 'Đổi', exact: true }).click()
  await page.getByLabel('Thư mục khác').check()
  await page.getByRole('button', { name: 'Chọn thư mục đích khác' }).click()
  await expect(page.getByRole('button', { name: 'Copy 1 file' })).toBeEnabled()
})

test('sends only numeric match totals and keeps preview when reporting fails', async ({ page }) => {
  const bodies: unknown[] = []
  await page.route(`**/api/studio/${studioId}/albums/${albumId}/file-match`, route => {
    bodies.push(route.request().postDataJSON())
    return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ statusMessage: 'Unavailable' }) })
  })
  await page.goto(`/studio/albums/${albumId}/filter?studio=${studioId}&version=${versionId}`)
  await page.getByRole('button', { name: 'Chọn thư mục ảnh gốc', exact: true }).click()
  await expect(page.getByText('1 ảnh khớp')).toBeVisible()
  await expect.poll(() => bodies.length).toBe(1)
  expect(bodies).toEqual([{ matchedCount: 1, missingCount: 0, ambiguousCount: 0 }])
  await expect(page.getByRole('alert')).toContainText('chưa ghi được số liệu thống kê')
  await expect(page.getByRole('button', { name: 'Copy 1 file' })).toBeEnabled()
})

test('copies without a missing-photo checkbox and labels the skip', async ({ page }) => {
  await mockManifest(page, ['A.JPG', 'B.JPG'])
  await page.goto(filterUrl)
  await page.getByRole('button', { name: 'Chọn thư mục ảnh gốc', exact: true }).click()
  await expect(page.getByText('1 ảnh khớp')).toBeVisible()
  await expect(page.getByRole('checkbox', { name: /ảnh thiếu/ })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Copy 1 file · bỏ qua 1 ảnh thiếu' })).toBeEnabled()
  await expect(page.getByRole('button', { name: 'Copy danh sách' })).toBeVisible()
})

test('warns about unknown extensions and skips them next to a known RAW', async ({ page }) => {
  await mockManifest(page, ['A.JPG', 'C.JPG'])
  await mockSourceTree(page, ['A.CR3', 'A.xyz', 'C.zzz'])
  await page.goto(filterUrl)
  await page.getByRole('button', { name: 'Chọn thư mục ảnh gốc', exact: true }).click()
  await expect(page.getByText('Có 1 file đuôi lạ sẽ được copy như RAW: .zzz (1). Kiểm tra lại nếu không phải ảnh RAW.')).toBeVisible()
  await expect(page.getByText('.xyz (1) bỏ qua vì đã có RAW')).toBeVisible()
  await expect(page.getByRole('button', { name: /^Cần xem/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('đuôi lạ', { exact: true })).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Copy 2 file', exact: true })).toBeEnabled()
})

test('resolves duplicates for a whole folder in one choice', async ({ page }) => {
  await mockManifest(page, ['A.JPG', 'B.JPG'])
  await mockSourceTree(page, ['Ngay1/A.CR3', 'Backup/A.CR3', 'Ngay1/B.CR3', 'Backup/B.CR3'])
  await page.goto(filterUrl)
  await page.getByRole('button', { name: 'Chọn thư mục ảnh gốc', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Copy 0 file', exact: true })).toBeDisabled()
  await page.getByRole('combobox', { name: 'Ưu tiên thư mục' }).click()
  await page.getByRole('option', { name: 'Backup (2 ảnh)' }).click()
  await expect(page.getByRole('button', { name: 'Copy 2 file', exact: true })).toBeEnabled()
  await expect(page.getByRole('combobox', { name: 'A.JPG' })).toContainText('Backup/A.CR3')
})

test('a second folder choice replaces earlier folder picks but keeps manual ones', async ({ page }) => {
  await mockManifest(page, ['A.JPG', 'B.JPG'])
  await mockSourceTree(page, ['Ngay1/A.CR3', 'Backup/A.CR3', 'Ngay1/B.CR3', 'Backup/B.CR3'])
  await page.goto(filterUrl)
  await page.getByRole('button', { name: 'Chọn thư mục ảnh gốc', exact: true }).click()
  await page.getByRole('combobox', { name: 'Ưu tiên thư mục' }).click()
  await page.getByRole('option', { name: 'Backup (2 ảnh)' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Đã gán' })).toHaveText('Đã gán 2 ảnh theo thư mục Backup')
  await page.getByRole('combobox', { name: 'B.JPG' }).click()
  await page.getByRole('option', { name: 'Bỏ qua file này' }).click()
  await page.getByRole('combobox', { name: 'Ưu tiên thư mục' }).click()
  await page.getByRole('option', { name: 'Ngay1 (2 ảnh)' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Đã gán' })).toHaveText('Đã gán 1 ảnh theo thư mục Ngay1')
  await expect(page.getByRole('combobox', { name: 'A.JPG' })).toContainText('Ngay1/A.CR3')
  await expect(page.getByRole('combobox', { name: 'B.JPG' })).toContainText('Bỏ qua file này')
  await expect(page.getByRole('button', { name: 'Copy 1 file', exact: true })).toBeEnabled()
})

test('skips every remaining duplicate in one click', async ({ page }) => {
  await mockManifest(page, ['A.JPG', 'B.JPG', 'C.JPG'])
  await mockSourceTree(page, ['Ngay1/A.CR3', 'Backup/A.CR3', 'Ngay1/B.CR3', 'Backup/B.CR3', 'C.CR3'])
  await page.goto(filterUrl)
  await page.getByRole('button', { name: 'Chọn thư mục ảnh gốc', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Copy 1 file', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: 'Bỏ qua tất cả ảnh còn lại' }).click()
  await expect(page.getByRole('button', { name: 'Copy 1 file', exact: true })).toBeEnabled()
})

test('changing options re-matches without reading the disk again', async ({ page }) => {
  await mockManifest(page, ['A.JPG'])
  await mockSourceTree(page, ['A.CR3', 'A.JPG'])
  await page.goto(filterUrl)
  await page.getByRole('button', { name: 'Chọn thư mục ảnh gốc', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Copy 1 file', exact: true })).toBeEnabled()
  await page.getByText('Tùy chọn nâng cao').click()
  await page.getByRole('combobox', { name: 'Loại file' }).click()
  await page.getByRole('option', { name: 'RAW + JPEG' }).click()
  await expect(page.getByRole('button', { name: /^Copy \d+ file/ })).toHaveText('Copy 2 file')
  expect(await page.evaluate(() => (window as unknown as { __entriesCalls: number }).__entriesCalls)).toBe(1)
})

test('ignores old copies in a relative destination without a marker', async ({ page }) => {
  await mockManifest(page, ['A.JPG'])
  await mockSourceTree(page, ['A.CR3', 'KhachA/DaLoc/A.CR3'])
  await page.goto(filterUrl)
  await page.getByRole('button', { name: 'Chọn thư mục ảnh gốc', exact: true }).click()
  await expect(page.getByText('1 mơ hồ')).toBeVisible()
  await page.getByRole('button', { name: 'Đổi', exact: true }).click()
  await page.getByLabel('Path con trong RAW').check()
  await expect(page.getByText('1 ảnh khớp')).toBeVisible()
  await expect(page.getByText('0 mơ hồ')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Copy 1 file', exact: true })).toBeEnabled()
  expect(await page.evaluate(() => (window as unknown as { __entriesCalls: number }).__entriesCalls)).toBe(1)
})

test('locks every source control while copying', async ({ page }) => {
  await page.addInitScript(() => {
    type Folder = { getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<unknown> }
    const original = (window as unknown as { showDirectoryPicker: () => Promise<Folder> }).showDirectoryPicker
    let release: () => void = () => {}
    const gate = new Promise<void>(resolve => { release = resolve })
    Object.assign(window, { __releaseCopy: release })
    Object.defineProperty(window, 'showDirectoryPicker', { configurable: true, value: async () => {
      const raw = await original()
      return { ...raw, async getDirectoryHandle(name: string, options?: { create?: boolean }) { if (options?.create) await gate; return raw.getDirectoryHandle(name, options) } }
    } })
  })
  await page.goto(filterUrl)
  await page.getByRole('button', { name: 'Chọn thư mục ảnh gốc', exact: true }).click()
  await page.getByRole('button', { name: 'Copy 1 file', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Dừng', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Chọn thư mục ảnh gốc', exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Nguồn chỉ đọc' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Quét lại' })).toBeDisabled()
  const progress = page.getByRole('status').filter({ hasText: /\/1 file/ })
  await expect(progress).toHaveText(/^\d+\/1 file$/)
  await expect(progress.getByRole('button')).toHaveCount(0)
  await page.evaluate(() => (window as unknown as { __releaseCopy(): void }).__releaseCopy())
  await expect(page.getByText('Hoàn tất 1')).toBeVisible()
})

// Real IndexedDB cannot store mocked handles (they carry functions), so a tiny shim keeps { name, mode }
// in sessionStorage (survives reload) and maps the name back to a handle from window.__handles.
async function mockRememberedStore(page: Page) {
  await page.addInitScript(() => {
    const later = (request: Record<string, unknown>, result: () => unknown) => {
      setTimeout(() => { request.result = result(); (request.onsuccess as (() => void) | undefined)?.() }, 0)
      return request
    }
    const store = {
      get(key: string) {
        return later({}, () => {
          const saved = sessionStorage.getItem(`idb:${key}`)
          if (!saved) return undefined
          const { name, mode } = JSON.parse(saved) as { name: string; mode: string }
          const handle = (window as unknown as { __handles?: Record<string, unknown> }).__handles?.[name]
          return handle ? { handle, mode } : undefined
        })
      },
      put(value: { handle: { name: string }; mode: string }, key: string) {
        return later({}, () => { sessionStorage.setItem(`idb:${key}`, JSON.stringify({ name: value.handle.name, mode: value.mode })); return key })
      },
      delete(key: string) { return later({}, () => { sessionStorage.removeItem(`idb:${key}`); return undefined }) },
    }
    const db = { objectStoreNames: { contains: () => true }, createObjectStore: () => store, transaction: () => ({ objectStore: () => store }), close() {} }
    Object.defineProperty(window, 'indexedDB', { configurable: true, value: { open: () => later({}, () => db) } })
  })
}

// Root handle from mockSourceTree, granted, registered for the shim; counts picker calls.
async function grantSourceTree(page: Page) {
  await page.addInitScript(() => {
    const picker = (window as unknown as { showDirectoryPicker: () => Promise<Record<string, unknown>> }).showDirectoryPicker
    let calls = 0
    Object.assign(window, { __pickerCalls: 0 })
    Object.defineProperty(window, 'showDirectoryPicker', { configurable: true, value: async () => {
      Object.assign(window, { __pickerCalls: ++calls })
      return picker()
    } })
    void picker().then(root => {
      const modes: string[] = []
      Object.assign(root, { async queryPermission() { return 'granted' }, async requestPermission({ mode }: { mode: string }) { modes.push(mode); return (window as unknown as { __permissionAnswer?: string }).__permissionAnswer ?? 'granted' } })
      Object.assign(window, { __permissionModes: modes })
      Object.assign(window, { __handles: { RAW: root } })
    })
  })
}

test('remembers the folder and reuses it with one click', async ({ page }) => {
  await mockRememberedStore(page)
  await mockSourceTree(page, ['A.CR3'])
  await grantSourceTree(page)
  await page.goto(filterUrl)
  await page.getByRole('button', { name: 'Chọn thư mục ảnh gốc', exact: true }).click()
  await expect(page.getByText('1 ảnh khớp')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Quên thư mục này' })).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: 'Dùng lại thư mục RAW' }).click()
  await expect(page.getByText('1 ảnh khớp')).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { __pickerCalls: number }).__pickerCalls)).toBe(0)
  expect(await page.evaluate(() => (window as unknown as { __permissionModes: string[] }).__permissionModes)).toEqual(['read'])
  await expect(page.getByRole('button', { name: 'Quên thư mục này' })).toBeVisible()
  await page.getByRole('button', { name: 'Quên thư mục này' }).click()
  await expect(page.getByRole('button', { name: 'Quên thư mục này' })).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem(`idb:album:11111111-1111-4111-8111-111111111111`))).toBeNull()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Chọn thư mục ảnh gốc', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Dùng lại thư mục/ })).toHaveCount(0)
})

test('falls back when the remembered folder is gone', async ({ page }) => {
  await mockRememberedStore(page)
  await page.addInitScript(() => {
    const gone = {
      kind: 'directory', name: 'RAW',
      async queryPermission() { return 'granted' }, async requestPermission() { return 'granted' },
      // eslint-disable-next-line require-yield
      async *entries() { throw new DOMException('missing', 'NotFoundError') },
      async getDirectoryHandle() { throw new DOMException('missing', 'NotFoundError') },
      async isSameEntry(other: unknown) { return other === this },
      async resolve() { return null },
    }
    Object.assign(window, { __handles: { RAW: gone } })
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1')
      sessionStorage.setItem(`idb:album:${'11111111-1111-4111-8111-111111111111'}`, JSON.stringify({ name: 'RAW', mode: 'readwrite' }))
    }
  })
  await page.goto(filterUrl)
  await page.getByRole('button', { name: 'Dùng lại thư mục RAW' }).click()
  await expect(page.getByText('Không mở lại được thư mục RAW, hãy chọn lại.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Chọn thư mục ảnh gốc', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Dùng lại thư mục/ })).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('idb:album:11111111-1111-4111-8111-111111111111'))).toBeNull()
})

test('forgets the remembered folder when access is denied on reuse', async ({ page }) => {
  await mockRememberedStore(page)
  await mockSourceTree(page, ['A.CR3'])
  await grantSourceTree(page)
  await page.addInitScript(() => Object.assign(window, { __permissionAnswer: 'denied' }))
  await page.goto(filterUrl)
  await page.getByRole('button', { name: 'Chọn thư mục ảnh gốc', exact: true }).click()
  await expect(page.getByText('1 ảnh khớp')).toBeVisible()
  // Saved once the forget button shows; reloading earlier could race the save.
  await expect(page.getByRole('button', { name: 'Quên thư mục này' })).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: 'Dùng lại thư mục RAW' }).click()
  await expect(page.getByRole('alert')).toHaveText('Không mở lại được thư mục RAW, hãy chọn lại.')
  expect(await page.evaluate(() => (window as unknown as { __permissionModes: string[] }).__permissionModes)).toEqual(['read'])
  await expect(page.getByRole('button', { name: /^Dùng lại thư mục/ })).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('idb:album:11111111-1111-4111-8111-111111111111'))).toBeNull()
})
