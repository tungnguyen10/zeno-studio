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
  await expect(page.getByText('Không tìm thấy')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Copy / })).toHaveCount(0)
  await page.evaluate(() => (window as unknown as { __releaseScan: () => void }).__releaseScan())
  await expect(page.getByText('B.JPG')).toBeVisible()
  await expect(page.getByText('C.JPG')).toBeVisible()
  await expect(page.getByText('A.JPG')).toHaveCount(0)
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
  await expect(page.getByText('Hãy thả cả thư mục chứa ảnh gốc.')).toBeVisible()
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
