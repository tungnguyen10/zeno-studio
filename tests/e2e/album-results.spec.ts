import { expect, test, type Page, type Route } from '@playwright/test'

const albumId = '11111111-1111-4111-8111-111111111111'
const studioId = '22222222-2222-4222-8222-222222222222'
const versionId = '33333333-3333-4333-8333-333333333333'
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000"><rect width="800" height="1000" fill="#cfd8c8"/></svg>'
const json = (route: Route, body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })

const item = (index: number, noted: boolean) => ({
  photoId: `photo-${index}`, filename: `IMG_${String(index).padStart(4, '0')}.jpg`, sourceFileId: `drive-${index}`, width: 800, height: 1000,
  notes: noted ? [{ text: `Làm sáng mặt ${index}` }] : [],
})

type Query = { notesFilter: string; search: string; cursor: string | null; versionId: string | null }

/** A version of `total` photos, the first `noted` of which have notes, served in pages like the real route. */
async function open(page: Page, { total = 5, noted = 2, guest = false, hold = (_query: Query): Promise<void> | void => {} } = {}) {
  const all = Array.from({ length: total }, (_, index) => item(index, index < noted))
  const queries: Query[] = []
  const exported: string[] = []
  const thumbnails: string[] = []
  const root = guest ? `/api/guest/albums/${albumId}` : `/api/studio/${studioId}/albums/${albumId}`
  await page.route('https://drive.google.com/thumbnail**', route => {
    thumbnails.push(route.request().url())
    return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg })
  })
  await page.route(`**${root}/results/export?*`, route => {
    exported.push(new URL(route.request().url()).search)
    return route.fulfill({ status: 200, contentType: 'text/plain', body: all.map(entry => entry.filename).join('\n') })
  })
  await page.route(`**${root}/results?*`, async route => {
    const params = new URL(route.request().url()).searchParams
    const query = { notesFilter: params.get('notesFilter')!, search: params.get('search') ?? '', cursor: params.get('cursor'), versionId: params.get('versionId') }
    queries.push(query)
    await hold(query)
    const matching = all.filter(entry => (query.notesFilter === 'all' || (query.notesFilter === 'with') === !!entry.notes.length) && entry.filename.includes(query.search))
    const start = Number(query.cursor ?? 0)
    return json(route, {
      title: 'Mai & Quang', selectionVersionId: versionId, versionNumber: 2, finalizedAt: '2026-10-17T03:30:00Z', total, notesCount: noted,
      items: matching.slice(start, start + 100), nextCursor: start + 100 < matching.length ? String(start + 100) : null,
    })
  })
  await page.goto(guest ? `/guest/albums/${albumId}/results` : `/studio/albums/${albumId}/results?studio=${studioId}`)
  return { queries, exported, thumbnails }
}

const tabs = (page: Page) => page.getByRole('navigation', { name: 'Lọc ảnh đã chốt' }).getByRole('button')
const rows = (page: Page) => page.getByRole('list', { name: 'Danh sách ảnh đã chốt' }).getByRole('listitem')

test('opens on the photos to retouch, note first and file name under it', async ({ page }) => {
  const { queries, thumbnails } = await open(page)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('5 ảnh đã chốt')
  await expect(page.getByRole('link', { name: '← Mai & Quang' })).toHaveAttribute('href', `/studio/albums/${albumId}?studio=${studioId}`)
  await expect(page.getByRole('main')).toContainText(/Chốt .*2026.*, phiên bản 2\. Danh sách này giữ nguyên trừ khi bạn mở vòng chọn mới\./)
  await expect(page.getByRole('link', { name: 'Lọc ảnh gốc' })).toHaveAttribute('href', `/studio/albums/${albumId}/filter?studio=${studioId}&version=${versionId}`)
  await expect(tabs(page)).toHaveText(['Cần chỉnh 2', 'Không ghi chú 3', 'Tất cả 5'])
  await expect(tabs(page).first()).toHaveAttribute('aria-pressed', 'true')
  await expect(rows(page)).toHaveCount(2)
  const note = rows(page).first().getByText('Làm sáng mặt 0')
  const name = rows(page).first().getByRole('heading', { name: 'IMG_0000.jpg' })
  expect((await note.boundingBox())!.y).toBeLessThan((await name.boundingBox())!.y)
  await expect.poll(() => thumbnails.some(url => url.includes('id=drive-0&'))).toBe(true)
  expect(queries.map(query => query.notesFilter)).toEqual(['with'])
})

test('opens on all photos when nothing has a note', async ({ page }) => {
  const { queries } = await open(page, { noted: 0 })
  await expect(tabs(page)).toHaveText(['Cần chỉnh 0', 'Không ghi chú 5', 'Tất cả 5'])
  await expect(tabs(page).nth(2)).toHaveAttribute('aria-pressed', 'true')
  await expect(rows(page)).toHaveCount(5)
  await expect(page.getByText('Không có ảnh phù hợp.')).toHaveCount(0)
  expect(queries.at(-1)).toMatchObject({ notesFilter: 'all', versionId })
})

test('switching tabs or searching starts again from the first page and ignores late answers', async ({ page }) => {
  let release = () => {}
  const late = new Promise<void>(resolve => { release = resolve })
  const { queries } = await open(page, { total: 250, noted: 2, hold: query => query.notesFilter === 'without' && !query.search ? late : undefined })
  await expect(rows(page)).toHaveCount(2)
  await tabs(page).nth(1).click()
  await expect.poll(() => queries.length).toBe(2)
  await tabs(page).nth(2).click()
  await expect(rows(page).first()).toContainText('IMG_0000.jpg')
  release()
  await expect(rows(page).first()).toContainText('IMG_0000.jpg')
  await expect(tabs(page).nth(2)).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('searchbox', { name: 'Tìm tên file' }).fill('IMG_0249')
  await expect(rows(page)).toHaveCount(1)
  expect(queries.at(-1)).toMatchObject({ notesFilter: 'all', search: 'IMG_0249', cursor: null, versionId })
})

test('copy and export cover the whole version from any tab', async ({ page, context, browserName }) => {
  if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const { exported } = await open(page)
  await expect(page.getByText('Copy và xuất áp dụng cho toàn bộ 5 ảnh.')).toBeVisible()
  await page.getByRole('button', { name: 'Copy tên file' }).click()
  await expect(page.getByText('Đã copy tên file.')).toBeVisible()
  await page.getByRole('button', { name: 'Xuất danh sách / ghi chú' }).click()
  await page.getByRole('button', { name: 'Selection CSV' }).click()
  await expect.poll(() => exported).toEqual([`?format=filenames-txt&versionId=${versionId}`, `?format=selection-csv&versionId=${versionId}`])
})

test('keeps 500 photos virtualized and reaches the last one', async ({ page }) => {
  await open(page, { total: 500, noted: 0 })
  await expect(rows(page).first()).toBeVisible()
  expect(await rows(page).count()).toBeLessThan(40)
  await expect.poll(async () => {
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    return page.getByRole('heading', { name: 'IMG_0499.jpg' }).count()
  }, { timeout: 15_000 }).toBe(1)
  expect(await rows(page).count()).toBeLessThan(40)
})

test('shows photos on the guest page, and a plain tile when one fails', async ({ page }) => {
  await open(page, { guest: true })
  await expect(page.getByRole('link', { name: '← Mai & Quang' })).toHaveAttribute('href', `/guest/albums/${albumId}`)
  await expect(rows(page).locator('img')).toHaveCount(2)
  await page.route('https://drive.google.com/thumbnail**', route => route.abort())
  await tabs(page).nth(1).click()
  await expect(rows(page)).toHaveCount(3)
  await expect(rows(page).locator('img')).toHaveCount(0)
})

for (const width of [320, 390, 768, 1440]) {
  test(`fits ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await open(page)
    await expect(rows(page)).toHaveCount(2)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
    for (const control of [...await tabs(page).all(), page.getByRole('button', { name: 'Copy tên file' }), page.getByRole('searchbox')]) {
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    }
  })
}
