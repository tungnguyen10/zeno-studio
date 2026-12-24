import { expect, test, type Page, type Route } from '@playwright/test'

const studioId = '33333333-3333-4333-8333-333333333333'
const albumId = '44444444-4444-4444-8444-444444444444'
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000"><rect width="800" height="1000" fill="#cfd8c8"/></svg>'
const inDays = (days: number) => new Date(Date.now() + days * 24 * 60 * 60 * 1000 - 60_000).toISOString()
const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
const longNote = `Làm sáng mặt, ${'xóa người đứng phía sau và cắt sát hơn một chút. '.repeat(6)}`
const photos = Array.from({ length: 6 }, (_, index) => ({
  id: `55555555-5555-4555-8555-${String(index).padStart(12, '0')}`,
  sourceFileId: `drive-${index}`, filename: `DSC_${index}.jpg`, width: 800, height: 1000, sortOrder: index,
  selected: index < 4, previouslyFinalized: false,
  note: index === 1 ? longNote : index === 2 ? 'Crop closer' : null,
}))
const workspace = {
  id: albumId, title: 'Mai & Quang', status: 'PUBLISHED', currentCycle: 1, expiresAt: inDays(2), canFinalize: true,
  hasResults: false, previousCount: 0, settings: { limitKind: 'maximum', limitMin: null, limitMax: 50 },
  photoCount: 6, selectedCount: 4, noteCount: 2, canEditDownloadSettings: true, downloadSettings: { enabled: false, allowSingle: true, allowSelected: true, allowAll: false, availableWhen: 'anytime' },
}

async function open(page: Page, over: Partial<Record<keyof typeof workspace, unknown>> = {}, role = 'owner') {
  const requests: { filters: string[]; finalized?: unknown } = { filters: [] }
  await page.route('https://drive.google.com/thumbnail**', route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg }))
  await page.route('**/api/studio', route => json(route, { studios: [{ id: studioId, name: 'Studio Mẫu', role }] }))
  await page.route(`**/api/studio/${studioId}/albums/${albumId}`, route => json(route, { ...workspace, ...over }))
  await page.route(`**/api/studio/${studioId}/albums/${albumId}/photos?*`, route => {
    const filter = new URL(route.request().url()).searchParams.get('filter')!
    requests.filters.push(filter)
    const items = filter === 'noted' ? photos.filter(photo => photo.note) : filter === 'selected' ? photos.filter(photo => photo.selected) : photos
    return json(route, { items, nextCursor: null, total: 6, selectedCount: 4 })
  })
  await page.route(`**/api/studio/${studioId}/albums/${albumId}/finalize`, route => {
    requests.finalized = route.request().postDataJSON()
    return json(route, { versionNumber: 1, count: 3, cycle: 1 })
  })
  await page.goto(`/studio/albums/${albumId}?studio=${studioId}`)
  await expect(page.getByRole('heading', { level: 1, name: (over.title as string) ?? workspace.title })).toBeVisible()
  return requests
}

const tabs = (page: Page) => page.getByRole('navigation', { name: 'Lọc ảnh' }).getByRole('button')
const tiles = (page: Page) => page.getByRole('list', { name: 'Ảnh trong album' }).getByRole('listitem')
const summary = (page: Page) => page.getByRole('complementary')
const pageOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)

test('keeps the status, count, deadline, finalize and sharing together beside the photos', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const requests = await open(page)
  const panel = summary(page)
  await expect(panel).toContainText('Khách đang chọn')
  await expect(panel).toContainText('4 trên 50 ảnh đã chọn')
  await expect(panel).toContainText('Còn 2 ngày để chọn, đến')
  await expect(panel).toContainText('2 ảnh có ghi chú chỉnh sửa')
  await expect(panel.getByRole('button', { name: 'Chốt 4 ảnh' })).toBeVisible()
  const sharing = panel.getByRole('region', { name: 'Chia sẻ với khách' })
  await expect(sharing.getByRole('button', { name: /^Sao chép link khách/ })).toHaveText('Sao chép link khách')
  await expect(sharing.getByRole('button', { name: /^Link và mã QR/ })).toBeVisible()
  await expect(page.getByRole('list', { name: 'Tiến trình album' })).toHaveCount(0)

  await expect(tabs(page)).toHaveText(['Khách đã chọn 4', 'Có ghi chú 2', 'Tất cả 6'])
  await expect(tabs(page).first()).toHaveAttribute('aria-pressed', 'true')
  await expect(tiles(page)).toHaveCount(4)
  expect(requests.filters[0]).toBe('selected')
  const [aside, photoList] = [(await panel.boundingBox())!, (await page.getByRole('list', { name: 'Ảnh trong album' }).boundingBox())!]
  expect(photoList.x).toBeGreaterThan(aside.x + aside.width)
})

test('lists the photos with notes and shows a whole note on request', async ({ page }) => {
  const requests = await open(page)
  await page.getByRole('button', { name: 'Có ghi chú 2' }).click()
  await expect(tiles(page)).toHaveCount(2)
  expect(requests.filters.at(-1)).toBe('noted')
  const note = page.getByRole('button', { name: 'Ghi chú của DSC_2.jpg' })
  await expect(note).toHaveText('Crop closer')
  await expect(note).toHaveAccessibleDescription('Crop closer')
  await page.getByRole('button', { name: 'Ghi chú của DSC_1.jpg' }).click()
  const dialog = page.getByRole('dialog', { name: 'Ghi chú của DSC_1.jpg' })
  await expect(dialog).toContainText(longNote.trim())
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  // Reading a note is not choosing the photo.
  await expect(page.getByRole('button', { name: 'Chốt 4 ảnh' })).toBeVisible()
})

for (const layout of ['Lưới', 'So le', 'Danh sách']) {
  test(`shows notes in the ${layout} layout`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await open(page)
    await page.getByRole('button', { name: layout, exact: true }).click()
    const note = page.getByRole('button', { name: 'Ghi chú của DSC_2.jpg' })
    await note.scrollIntoViewIfNeeded()
    await note.click()
    await expect(page.getByRole('dialog', { name: 'Ghi chú của DSC_2.jpg' })).toBeVisible()
  })
}

test('leaves a photo out while the notes filter is on', async ({ page }) => {
  const requests = await open(page)
  await page.getByRole('button', { name: 'Có ghi chú 2' }).click()
  await expect(tiles(page)).toHaveCount(2)
  await page.getByRole('button', { name: 'Chốt DSC_2.jpg' }).click()
  await expect(page.getByRole('button', { name: 'Chốt DSC_2.jpg' })).toHaveAttribute('aria-pressed', 'false')
  await page.getByRole('button', { name: 'Khách đã chọn 4' }).click()
  await expect(page.getByRole('button', { name: 'Chốt DSC_2.jpg' })).toHaveAttribute('aria-pressed', 'false')
  await page.getByRole('button', { name: 'Chốt 3 ảnh' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Chốt 3 ảnh' }).click()
  await expect.poll(() => requests.finalized).toEqual({ include: [], exclude: [photos[2]!.id], expectedCount: 3 })
})

test('keeps finalize at the bottom of a phone and the menu on screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 })
  await open(page)
  const finalize = page.getByRole('button', { name: 'Chốt 4 ảnh' })
  for (const scroll of [0, 100_000]) {
    await page.evaluate(top => window.scrollTo(0, top), scroll)
    const box = (await finalize.boundingBox())!
    expect(box.y + box.height).toBeGreaterThan(700 - 40)
    expect(box.y + box.height).toBeLessThanOrEqual(700)
  }
  // The last photo can still be scrolled clear of the fixed bar.
  const last = (await tiles(page).last().boundingBox())!
  expect(last.y + last.height).toBeLessThanOrEqual((await finalize.boundingBox())!.y)
  await page.getByRole('button', { name: 'Thao tác khác' }).click()
  const item = page.getByRole('button', { name: 'Quyền tải ảnh gốc' })
  await expect(item).toBeInViewport({ ratio: 1 })
  expect((await item.boundingBox())!.y).toBeGreaterThan(350)
})

test('fits a long title at every width', async ({ page }) => {
  await open(page, { title: `${'Khôngcódấucách'.repeat(6)} ${'rất dài '.repeat(8)}`.trim() })
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 })
    await expect.poll(() => pageOverflow(page), { message: `${width}px` }).toBeLessThanOrEqual(0)
  }
})

test('offers no finalize to someone who may not finalize', async ({ page }) => {
  await open(page, { canFinalize: false, canEditDownloadSettings: false }, 'retoucher')
  await expect(page.getByRole('button', { name: /^Chốt/ })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Sao chép link khách/ })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Chia sẻ với khách' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Thao tác khác' })).toHaveCount(0)
})

test('shows no counts for an expired guest album, whose choices the guest can no longer read', async ({ page }) => {
  await page.route(`**/api/guest/albums/${albumId}`, route => json(route, { ...workspace, expiresAt: inDays(-1), canEditDownloadSettings: false, selectedCount: 0, noteCount: 0 }))
  await page.route(`**/api/guest/albums/${albumId}/photos?*`, route => json(route, { items: photos, nextCursor: null, total: 6, selectedCount: 0 }))
  await page.route('https://drive.google.com/thumbnail**', route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg }))
  await page.goto(`/guest/albums/${albumId}`)
  // Said once, with its date, not as a status and then again below it.
  await expect(summary(page).getByText(/Hết hạn/)).toHaveText([/^Hết hạn \d/])
  await expect(summary(page)).not.toContainText('ảnh đã chọn')
  // A tab that could only be empty would say the client chose nothing.
  await expect(tabs(page)).toHaveText(['Tất cả'])
  await expect(summary(page).getByText('0', { exact: true })).toHaveCount(0)
})

test('keeps a note clear of the file name under it', async ({ page }) => {
  await open(page, { status: 'FINALIZED' })
  const note = page.getByRole('button', { name: 'Ghi chú của DSC_2.jpg' })
  const name = tiles(page).getByText('DSC_2.jpg', { exact: true })
  await expect(name).toBeVisible()
  const [noteBox, nameBox] = [(await note.boundingBox())!, (await name.boundingBox())!]
  // The caption is padded above its text, so compare with where the text starts.
  const textTop = nameBox.y + await name.evaluate(element => parseFloat(getComputedStyle(element).paddingTop))
  expect(noteBox.y + noteBox.height).toBeLessThanOrEqual(textTop)
})

test('starts a draft on all its photos with publishing first', async ({ page }) => {
  const requests = await open(page, { status: 'DRAFT', selectedCount: 0, noteCount: 0 })
  await expect(summary(page)).toContainText('6 ảnh trong album')
  await expect(summary(page).getByRole('button', { name: 'Xuất bản' })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Chốt/ })).toHaveCount(0)
  expect(requests.filters[0]).toBe('all')
})

for (const { code, text } of [
  { code: 'drive.noAccess', text: 'Không mở được folder này' },
  { code: 'drive.empty', text: 'Thư mục Drive không có ảnh có thể sử dụng' },
]) {
  test(`shows a ${code} error under the folder link`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.route('**/api/auth/get-session', route => json(route, { user: { id: 'owner', name: 'Owner', email: 'owner@example.com', emailVerified: true }, session: { id: 's', userId: 'owner' } }))
    await page.route('**/api/studio', route => json(route, { studios: [{ id: studioId, name: 'Studio Mẫu', role: 'owner' }] }))
    await page.route(`**/api/studio/${studioId}/albums`, route => route.request().method() === 'POST'
      ? json(route, { statusMessage: 'x', data: { code } }, 400)
      : json(route, { albums: [] }))
    await page.goto('/studio')
    await page.getByRole('button', { name: 'Tạo album đầu tiên' }).click()
    const dialog = page.getByRole('dialog', { name: 'Tạo album từ Google Drive' })
    await dialog.getByLabel('Tên album').fill('Mai & Quang')
    const link = dialog.getByLabel('Link folder Drive')
    await link.fill('https://drive.google.com/drive/folders/folder123')
    await dialog.getByRole('button', { name: 'Tạo album nháp' }).click()
    const alert = dialog.getByRole('alert')
    await expect(alert).toContainText(text)
    await expect(link).toHaveAttribute('aria-invalid', 'true')
    await expect(link).toHaveAccessibleDescription(new RegExp(text))
    expect((await alert.boundingBox())!.y).toBeLessThan((await dialog.getByLabel('Tối đa ảnh chọn').boundingBox())!.y)
    if (code === 'drive.noAccess') await expect(alert.getByRole('listitem')).toHaveCount(3)
    await expect(dialog.getByRole('button', { name: 'Thử lại' })).toBeVisible()
    // Editing the link clears the complaint about the old one.
    await link.fill('https://drive.google.com/drive/folders/other')
    await expect(alert).toHaveCount(0)
    await expect(dialog.getByRole('button', { name: 'Tạo album nháp' })).toBeVisible()
  })
}
