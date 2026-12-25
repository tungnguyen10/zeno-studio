import { expect, test } from '@playwright/test'

test('standalone file filter explains the copy workflow', async ({ page }) => {
  await page.goto('/tools/file-filter')
  await expect(page.getByRole('heading', { name: 'Lọc file theo danh sách ảnh' })).toBeVisible()
  await expect(page.getByLabel('Tên file cần tìm')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Chọn thư mục ảnh gốc', exact: true })).toBeVisible()
  await expect(page.getByText('Chỉ copy, không xóa file nguồn')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Xem kết quả so khớp' })).toHaveCount(0)
})

test('matches automatically and copies only resolved files', async ({ page }) => {
  await page.addInitScript(() => {
    const makeFile = (name: string) => ({ kind: 'file', name, getFile: async () => new File(['raw bytes'], name) })
    const folder = (name: string, files: string[]) => ({
      kind: 'directory', name,
      async *entries() { for (const filename of files) yield [filename, makeFile(filename)] },
    })
    const source: Record<string, unknown> = {
      kind: 'directory', name: 'Source',
      async isSameEntry() { return false },
      async getDirectoryHandle(name: string, options?: { create?: boolean }) {
        if (name === 'SELECTED' && options?.create) return destination
        throw new DOMException('not found', 'NotFoundError')
      },
      async *entries() {
        yield ['A.CR3', makeFile('A.CR3')]
        yield ['set-1', folder('set-1', ['B.CR3'])]
        yield ['set-2', folder('set-2', ['B.CR3'])]
      },
    }
    const stored = new Map<string, Uint8Array[]>()
    const destination: Record<string, unknown> = {
      kind: 'directory', name: 'SELECTED',
      async *entries() { for (const key of stored.keys()) yield [key, { kind: 'file', name: key }] },
      async isSameEntry() { return false },
      async getFileHandle(name: string, options?: { create?: boolean }) {
        if (!options?.create) {
          if (stored.has(name)) return {}
          throw new DOMException('not found', 'NotFoundError')
        }
        stored.set(name, [])
        return { createWritable: async () => new WritableStream<Uint8Array>({ write(chunk) { stored.get(name)!.push(chunk) } }), getFile: async () => new File(stored.get(name)!, name) }
      },
    }
    Object.defineProperty(window, 'showDirectoryPicker', {
      configurable: true,
      value: async () => source,
    })
  })

  await page.goto('/tools/file-filter')
  await page.getByLabel('Tên file cần tìm').fill('A.JPG\nB.JPG\nC.JPG')
  await page.getByRole('button', { name: 'Chọn thư mục ảnh gốc', exact: true }).click()
  await expect(page.getByText('C.JPG')).toBeVisible()
  await page.getByRole('combobox', { name: 'B.JPG' }).click()
  await page.getByRole('option', { name: 'set-1/B.CR3' }).click()
  await page.getByRole('button', { name: 'Copy 2 file · bỏ qua 1 ảnh thiếu' }).click()
  await expect(page.getByText('Đã copy 2 file; bỏ qua 0; lỗi 0.')).toBeVisible()
})

test('names pasted while a scan is held produce one correct match', async ({ page }) => {
  await page.addInitScript(() => {
    let release: () => void = () => {}
    const gate = new Promise<void>(resolve => { release = resolve })
    Object.assign(window, { __releaseScan: release })
    const file = (name: string) => ({ kind: 'file', name, getFile: async () => new File(['raw'], name) })
    const source = {
      kind: 'directory', name: 'Source',
      async *entries() { await gate; yield ['A.CR3', file('A.CR3')] },
      async getDirectoryHandle() { throw new DOMException('Missing', 'NotFoundError') },
    }
    Object.defineProperty(window, 'showDirectoryPicker', { configurable: true, value: async () => source })
  })
  await page.goto('/tools/file-filter')
  await page.getByRole('button', { name: 'Chọn thư mục ảnh gốc', exact: true }).click()
  await expect(page.getByText(/Đang quét \d+ mục/)).toBeVisible()
  await page.getByLabel('Tên file cần tìm').fill('A.JPG\nB.JPG\nC.JPG')
  await page.waitForTimeout(500)
  // With its dot, the text is a row of the results and not the question under the tool.
  const missing = page.getByText('· Không tìm thấy')
  await expect(missing).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Copy / })).toHaveCount(0)
  await page.evaluate(() => (window as unknown as { __releaseScan: () => void }).__releaseScan())
  await expect(page.getByText('B.JPG')).toBeVisible()
  await expect(page.getByText('C.JPG')).toBeVisible()
  await expect(page.getByText('A.JPG')).toHaveCount(0)
  await expect(missing).toHaveCount(2)
  await expect(page.getByText('1 ảnh khớp', { exact: false })).toBeVisible()
})

// Drops a synthetic item whose getAsFileSystemHandle resolves to window.__dropped.
async function dropOnSource(page: import('@playwright/test').Page) {
  const zone = page.getByTestId('source-drop-zone')
  await expect(zone).toBeVisible()
  await zone.evaluate(element => {
    const item = { kind: 'file', getAsFileSystemHandle: async () => (window as unknown as { __dropped: unknown }).__dropped }
    for (const type of ['dragover', 'drop']) {
      const event = new Event(type, { bubbles: true, cancelable: true })
      Object.defineProperty(event, 'dataTransfer', { value: { items: [item], dropEffect: 'none' } })
      element.dispatchEvent(event)
    }
  })
}

test('asks for a folder when a file is dropped', async ({ page }) => {
  await page.addInitScript(() => Object.assign(window, { __dropped: { kind: 'file', name: 'A.CR3' } }))
  await page.goto('/tools/file-filter')
  await dropOnSource(page)
  await expect(page.getByRole('alert')).toHaveText('Hãy thả cả thư mục chứa ảnh gốc.')
})

test('uses a dropped folder as source', async ({ page }) => {
  await page.addInitScript(() => {
    const file = (name: string) => ({ kind: 'file', name, getFile: async () => new File(['raw'], name) })
    Object.assign(window, { __dropped: {
      kind: 'directory', name: 'Dropped',
      async queryPermission() { return 'prompt' }, async requestPermission() { return 'granted' },
      async *entries() { yield ['A.CR3', file('A.CR3')] },
      async getDirectoryHandle() { throw new DOMException('missing', 'NotFoundError') },
      async isSameEntry(other: unknown) { return other === this },
    } })
  })
  await page.goto('/tools/file-filter')
  await page.getByLabel('Tên file cần tìm').fill('A.JPG')
  await dropOnSource(page)
  await expect(page.getByText('1 ảnh khớp')).toBeVisible()
  await expect(page.getByText('Dropped', { exact: true })).toBeVisible()
})

// A dropped folder with read access only; write access answers window.__writeAnswer ('throw' = SecurityError,
// as Chrome does without a user gesture). Records permission requests and files written to SELECTED.
async function mockReadOnlyDrop(page: import('@playwright/test').Page, writeAnswer: 'throw' | 'denied' | 'granted') {
  await page.addInitScript(answer => {
    const requests: string[] = []
    const written: string[] = []
    const stored = new Map<string, Uint8Array[]>()
    const file = (name: string) => ({ kind: 'file', name, getFile: async () => new File(['raw'], name) })
    const selected = {
      kind: 'directory', name: 'SELECTED',
      async *entries() { for (const key of stored.keys()) yield [key, { kind: 'file', name: key }] },
      async isSameEntry() { return false },
      async getFileHandle(name: string, options?: { create?: boolean }) {
        if (!options?.create) {
          if (stored.has(name)) return {}
          throw new DOMException('missing', 'NotFoundError')
        }
        written.push(name)
        stored.set(name, [])
        return { createWritable: async () => new WritableStream<Uint8Array>({ write(chunk) { stored.get(name)!.push(chunk) } }), getFile: async () => new File(stored.get(name)!, name) }
      },
    }
    Object.assign(window, { __writeAnswer: answer, __permissionRequests: requests, __written: written, __dropped: {
      kind: 'directory', name: 'Dropped',
      async queryPermission({ mode }: { mode: string }) { return mode === 'read' ? 'granted' : 'prompt' },
      async requestPermission({ mode }: { mode: string }) {
        requests.push(mode)
        if (mode === 'read') return 'granted'
        const current = (window as unknown as { __writeAnswer: string }).__writeAnswer
        if (current === 'throw') throw new DOMException('User activation is required to request permissions.', 'SecurityError')
        return current
      },
      async *entries() { yield ['A.CR3', file('A.CR3')] },
      async getDirectoryHandle(name: string, options?: { create?: boolean }) {
        if (name === 'SELECTED' && options?.create) return selected
        throw new DOMException('missing', 'NotFoundError')
      },
      async isSameEntry(other: unknown) { return other === this },
    } })
  }, writeAnswer)
}

const writeDenied = 'Cần quyền ghi vào thư mục Dropped để tạo thư mục đích. Hãy cho phép hoặc chọn "Thư mục khác".'

test('scans a dropped folder with read access even when write access needs a gesture', async ({ page }) => {
  await mockReadOnlyDrop(page, 'throw')
  await page.goto('/tools/file-filter')
  await page.getByLabel('Tên file cần tìm').fill('A.JPG')
  await dropOnSource(page)
  await expect(page.getByText('1 ảnh khớp')).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { __permissionRequests: string[] }).__permissionRequests)).not.toContain('readwrite')
  await page.getByRole('button', { name: 'Copy 1 file', exact: true }).click()
  await expect(page.getByText(writeDenied)).toBeVisible()
  await expect(page.getByText('User activation is required', { exact: false })).toHaveCount(0)
  expect(await page.evaluate(() => (window as unknown as { __written: string[] }).__written)).toEqual([])
})

test('asks for write access on Copy and copies only once it is granted', async ({ page }) => {
  await mockReadOnlyDrop(page, 'denied')
  await page.goto('/tools/file-filter')
  await page.getByLabel('Tên file cần tìm').fill('A.JPG')
  await dropOnSource(page)
  await expect(page.getByText('1 ảnh khớp')).toBeVisible()
  await page.getByRole('button', { name: 'Copy 1 file', exact: true }).click()
  await expect(page.getByText(writeDenied)).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { __permissionRequests: string[] }).__permissionRequests)).toContain('readwrite')
  expect(await page.evaluate(() => (window as unknown as { __written: string[] }).__written)).toEqual([])
  await page.evaluate(() => Object.assign(window, { __writeAnswer: 'granted' }))
  await page.getByRole('button', { name: 'Copy 1 file', exact: true }).click()
  await expect(page.getByText('Đã copy 1 file; bỏ qua 0; lỗi 0.')).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { __written: string[] }).__written)).toContain('A.CR3')
})

// Source with A.CR3 and B.CR3; creating SELECTED waits for window.__releaseCopy() when gated.
async function mockGatedSource(page: import('@playwright/test').Page, gated: boolean) {
  await page.addInitScript(gated => {
    let release: () => void = () => {}
    const gate = gated ? new Promise<void>(resolve => { release = resolve }) : Promise.resolve()
    Object.assign(window, { __releaseCopy: release })
    const file = (name: string) => ({ kind: 'file', name, getFile: async () => new File(['raw'], name) })
    const stored = new Map<string, Uint8Array[]>()
    const selected = {
      kind: 'directory', name: 'SELECTED',
      async *entries() { for (const key of stored.keys()) yield [key, { kind: 'file', name: key }] },
      async isSameEntry() { return false },
      async getFileHandle(name: string, options?: { create?: boolean }) {
        if (!options?.create) {
          if (stored.has(name)) return {}
          throw new DOMException('missing', 'NotFoundError')
        }
        stored.set(name, [])
        return { createWritable: async () => new WritableStream<Uint8Array>({ write(chunk) { stored.get(name)!.push(chunk) } }), getFile: async () => new File(stored.get(name)!, name) }
      },
    }
    const source = {
      kind: 'directory', name: 'Source',
      async isSameEntry(other: unknown) { return other === this },
      async *entries() { yield ['A.CR3', file('A.CR3')]; yield ['B.CR3', file('B.CR3')] },
      async getDirectoryHandle(name: string, options?: { create?: boolean }) {
        if (name === 'SELECTED' && options?.create) { await gate; return selected }
        throw new DOMException('missing', 'NotFoundError')
      },
    }
    Object.defineProperty(window, 'showDirectoryPicker', { configurable: true, value: async () => source })
  }, gated)
}

test('locks the name list while copying', async ({ page }) => {
  await mockGatedSource(page, true)
  await page.goto('/tools/file-filter')
  await page.getByLabel('Tên file cần tìm').fill('A.JPG\nB.JPG')
  await page.getByRole('button', { name: 'Chọn thư mục ảnh gốc', exact: true }).click()
  await page.getByRole('button', { name: 'Copy 2 file', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Dừng', exact: true })).toBeVisible()
  await expect(page.getByLabel('Tên file cần tìm')).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Xóa', exact: true })).toBeDisabled()
  const progress = page.getByRole('status').filter({ hasText: /\/2 file/ })
  await expect(progress).toHaveText(/^\d+\/2 file$/)
  await expect(progress.getByRole('button')).toHaveCount(0)
  await page.evaluate(() => (window as unknown as { __releaseCopy(): void }).__releaseCopy())
  await expect(page.getByText('Đã copy 2 file; bỏ qua 0; lỗi 0.')).toBeVisible()
  await expect(page.getByLabel('Tên file cần tìm')).toBeEnabled()
})

test('the previous copy report keeps the names that were copied', async ({ page }) => {
  await mockGatedSource(page, false)
  await page.goto('/tools/file-filter')
  await page.getByLabel('Tên file cần tìm').fill('A.JPG\nB.JPG')
  await page.getByRole('button', { name: 'Chọn thư mục ảnh gốc', exact: true }).click()
  await page.getByRole('button', { name: 'Copy 2 file', exact: true }).click()
  await expect(page.getByText('Đã copy 2 file; bỏ qua 0; lỗi 0.')).toBeVisible()
  await page.getByLabel('Tên file cần tìm').fill('C.JPG\nD.JPG')
  await expect(page.getByText('Lần copy trước: Hoàn tất 2', { exact: false })).toBeVisible()
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Tải báo cáo lần trước' }).click()])
  const fs = await import('node:fs/promises')
  const report = await fs.readFile((await download.path())!, 'utf8')
  expect(report).toContain('A.JPG')
  expect(report).toContain('B.JPG')
  expect(report).not.toContain('C.JPG')
  expect(report).not.toContain('D.JPG')
})

test('ignores a drop of more than one item', async ({ page }) => {
  await page.addInitScript(() => Object.assign(window, { __dropped: { kind: 'directory', name: 'One' } }))
  await page.goto('/tools/file-filter')
  const zone = page.getByTestId('source-drop-zone')
  await expect(zone).toBeVisible()
  await zone.evaluate(element => {
    const item = { kind: 'file', getAsFileSystemHandle: async () => (window as unknown as { __dropped: unknown }).__dropped }
    const event = new Event('drop', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'dataTransfer', { value: { items: [item, item], dropEffect: 'none' } })
    element.dispatchEvent(event)
  })
  await expect(page.getByRole('alert')).toHaveText('Chỉ thả một thư mục chứa ảnh gốc.')
  await expect(page.getByText('One', { exact: true })).toHaveCount(0)
})
