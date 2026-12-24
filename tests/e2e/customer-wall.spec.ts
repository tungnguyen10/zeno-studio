import { expect, test, type Page, type Route } from '@playwright/test'

const albumId = '11111111-1111-4111-8111-111111111111'
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000"><rect width="800" height="1000" fill="#cfd8c8"/></svg>'
const id = (index: number) => `22222222-2222-4222-8222-${String(index).padStart(12, '0')}`
const name = (index: number) => `IMG_${index}.jpg`

interface Options {
  total?: number
  max?: number | null
  status?: 'PUBLISHED' | 'FINALIZED'
  chosen?: number[]
  noted?: number[]
  canDownload?: boolean
}

const json = (route: Route, body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })

/** A small album whose server keeps the selection and applies the limit, like the real one. */
async function mockAlbum(page: Page, { total = 12, max = 8, status = 'PUBLISHED', chosen = [], noted = [], canDownload = false }: Options = {}) {
  const selected = new Set(chosen.map(id))
  const requests: string[] = []
  let version = 0
  const photo = (index: number) => ({ id: id(index), sourceFileId: `drive-${index}`, filename: name(index), width: index % 3 === 0 ? 1500 : 800, height: 1000, status: 'READY', sortOrder: index, selected: selected.has(id(index)) })
  await page.route('https://drive.google.com/thumbnail**', route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg }))
  await page.route(`**/api/album/${albumId}/**`, route => {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname
    if (path.endsWith('/access')) return json(route, { album: {
      id: albumId, title: 'Mai & Quang', status, currentCycle: 1, expiresAt: '2030-01-01T12:00:00Z', joined: true, canJoin: false,
      settings: { limitKind: max === null ? 'unlimited' : 'maximum', limitMin: null, limitMax: max },
      download: { canSingle: false, canSelected: canDownload, canAll: false, reason: null, selectedSource: status === 'PUBLISHED' ? 'live' : 'snapshot', selectedCount: canDownload ? selected.size : 0 },
    } })
    const all = Array.from({ length: total }, (_, index) => photo(index))
    if (path.endsWith('/photos')) {
      const filter = url.searchParams.get('filter') ?? 'all'
      requests.push(filter)
      return json(route, { items: filter === 'selected' ? all.filter(item => item.selected) : all, nextCursor: null, total, selectedCount: selected.size })
    }
    if (path.endsWith('/selection')) return json(route, { version, selectedPhotoIds: [...selected] })
    if (path.includes('/selection/')) {
      const photoId = path.split('/').at(-1)!
      const wanted = (request.postDataJSON() as { selected: boolean }).selected
      if (wanted && max !== null && selected.size >= max) return json(route, { status: 'limit_reached', cycle: 1, changed: false, version, selected: false, count: selected.size })
      if (wanted) selected.add(photoId)
      else selected.delete(photoId)
      return json(route, { status: 'saved', cycle: 1, changed: true, version: ++version, selected: wanted, count: selected.size })
    }
    if (path.endsWith('/notes')) return json(route, { notes: noted.map(index => ({ photoId: id(index), body: 'Sáng hơn' })) })
    if (path.includes('/image')) return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg })
    if (path.endsWith('/download/plan')) return json(route, { kind: 'selected', cycle: 1, totalFiles: selected.size, totalBytes: 3, unavailable: [], parts: [] })
    return json(route, null)
  })
  return { requests, selected }
}

const open = (page: Page) => page.goto(`/album/${albumId}`)
const dock = (page: Page) => page.getByRole('region', { name: 'Lựa chọn của bạn' })
const heart = (page: Page, index: number) => page.getByRole('button', { name: new RegExp(`^(Chọn|Bỏ chọn) ${name(index).replace('.', '\\.')}$`) })
const tile = (page: Page, index: number) => page.getByRole('button', { name: `Mở ảnh ${name(index)}`, exact: true })

async function pressedLayout(page: Page) {
  await page.getByRole('button', { name: 'Đổi cách xem' }).click()
  const pressed = await page.getByRole('group', { name: 'Kiểu hiển thị' }).locator('[aria-pressed="true"]').innerText()
  await page.keyboard.press('Escape')
  return pressed.trim()
}

for (const [width, expected] of [[390, 'So le'], [639, 'So le'], [640, 'Hàng đều'], [1280, 'Hàng đều']] as const) {
  test(`with no stored choice a ${width} px screen starts with "${expected}"`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await mockAlbum(page)
    await open(page)
    await expect(tile(page, 0)).toBeVisible()
    expect(await pressedLayout(page)).toBe(expected)
    expect(await page.evaluate(() => localStorage.getItem('zeno-gallery-layout'))).toBeNull()
  })
}

test('a stored layout wins over the screen size', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => localStorage.setItem('zeno-gallery-layout', 'justified'))
  await mockAlbum(page)
  await open(page)
  await expect(tile(page, 0)).toBeVisible()
  expect(await pressedLayout(page)).toBe('Hàng đều')
})

test('photos run to the screen edge with 4 px gaps, without filenames, with the heart at the bottom right', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await mockAlbum(page, { chosen: [0], noted: [0, 1] })
  await open(page)
  await expect(tile(page, 1)).toBeVisible()
  const first = (await tile(page, 0).boundingBox())!
  const second = (await tile(page, 1).boundingBox())!
  expect(Math.round(first.x)).toBe(4)
  expect(Math.round(second.x - first.x - first.width)).toBe(4)
  expect(Math.round(second.x + second.width)).toBe(386)
  await expect(page.getByRole('list', { name: 'Ảnh trong album' }).getByText(name(0))).toHaveCount(0)
  const button = (await heart(page, 0).boundingBox())!
  expect(button.width).toBeGreaterThanOrEqual(44)
  expect(first.x + first.width - button.x - button.width).toBeLessThanOrEqual(8)
  expect(first.y + first.height - button.y - button.height).toBeLessThanOrEqual(8)
  // Only a chosen photo shows its note: the server hides the others until they are chosen again.
  const items = page.getByRole('list', { name: 'Ảnh trong album' }).getByRole('listitem')
  await expect(items.nth(0).getByText('Ghi chú', { exact: true })).toBeVisible()
  await expect(items.nth(1).getByText('Ghi chú', { exact: true })).toHaveCount(0)
})

test('the dock counts hearts against the limit and Review shows only the picks', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const server = await mockAlbum(page)
  await open(page)
  await expect(dock(page)).toContainText('Chạm tim để chọn')
  await expect(dock(page).getByRole('button', { name: 'Xem lại' })).toHaveCount(0)
  // Written as in the design: day and month, with the year only when it is not this one.
  await expect(page.getByText('Chọn tối đa 8 ảnh trước ngày 1 tháng 1, 2030.')).toBeVisible()
  await heart(page, 0).click()
  await heart(page, 1).click()
  await expect(dock(page)).toContainText('2/8 ảnh đã chọn')
  await expect(page.getByRole('button', { name: 'Ảnh bạn chọn 2' })).toHaveAttribute('aria-pressed', 'false')
  await dock(page).getByRole('button', { name: 'Xem lại' }).click()
  await expect(page.getByRole('button', { name: 'Ảnh bạn chọn 2' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('list', { name: 'Ảnh trong album' }).getByRole('listitem')).toHaveCount(2)
  expect(server.requests.at(-1)).toBe('selected')
  await page.getByRole('button', { name: 'Tất cả ảnh' }).click()
  await expect(page.getByRole('list', { name: 'Ảnh trong album' }).getByRole('listitem').nth(2)).toBeVisible()
})

test('the ninth heart with a limit of 8 stays unchosen and the dock says why', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const server = await mockAlbum(page, { chosen: [0, 1, 2, 3, 4, 5, 6, 7] })
  await open(page)
  await expect(dock(page)).toContainText('8/8 ảnh đã chọn')
  await heart(page, 8).click()
  await expect(dock(page).getByRole('status')).toHaveText('Đã chọn đủ 8 ảnh. Bỏ một ảnh để chọn ảnh khác.')
  await expect(heart(page, 8)).toHaveAttribute('aria-pressed', 'false')
  await expect(dock(page)).toContainText('8/8 ảnh đã chọn')
  // Said once, by the dock alone.
  await expect(page.getByText('Đã chọn đủ 8 ảnh.', { exact: false })).toHaveCount(1)
  expect(server.selected.size).toBe(8)
  await heart(page, 0).click()
  await expect(dock(page).getByRole('status')).toHaveText('')
  await expect(dock(page)).toContainText('7/8 ảnh đã chọn')
})

test('without a limit the dock counts and draws no progress bar', async ({ page }) => {
  await mockAlbum(page, { max: null, chosen: [0, 1] })
  await open(page)
  await expect(dock(page)).toContainText('2 ảnh đã chọn')
  await expect(dock(page).locator('[data-progress]')).toHaveCount(0)
})

for (const viewport of [{ width: 320, height: 568 }, { width: 844, height: 390 }]) {
  test(`the last photo's heart stays clickable above the dock at ${viewport.width}×${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport)
    const server = await mockAlbum(page, { chosen: [0, 1, 2, 3, 4, 5, 6] })
    await open(page)
    await expect(dock(page)).toContainText('7/8 ảnh đã chọn')
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await expect(heart(page, 11)).toBeVisible()
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await heart(page, 11).click()
    await expect(dock(page)).toContainText('8/8 ảnh đã chọn')
    expect(server.selected.has(id(11))).toBe(true)
    // Also with the tallest dock, the one that explains the limit.
    await page.evaluate(() => window.scrollTo(0, 0))
    await heart(page, 7).click()
    await expect(dock(page).getByRole('status')).toContainText('Đã chọn đủ 8 ảnh.')
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    const last = (await heart(page, 11).boundingBox())!
    expect(last.y + last.height).toBeLessThanOrEqual((await dock(page).boundingBox())!.y)
  })
}

test('a finalized album shows the final photos, with their download', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const server = await mockAlbum(page, { status: 'FINALIZED', chosen: [2, 5, 7], canDownload: true })
  await open(page)
  await expect(page.getByRole('heading', { name: '3 ảnh đã chốt của bạn' })).toBeVisible()
  await expect(page.getByText('Studio đã chốt bộ ảnh này.', { exact: false })).toBeVisible()
  await expect(page.getByRole('list', { name: 'Ảnh trong album' }).getByRole('listitem')).toHaveCount(3)
  expect(server.requests).toEqual(['selected'])
  await page.getByRole('button', { name: `Mở ảnh ${name(2)}` }).click()
  await expect(page.getByRole('dialog').getByText('1 / 3')).toBeVisible()
  await page.getByRole('button', { name: 'Đóng ảnh' }).click()
  await expect(dock(page)).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^(Chọn|Bỏ chọn) / })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Tải xuống' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Tải 3 ảnh' }).click()
  await expect(page.getByRole('dialog', { name: 'Tải ảnh gốc' })).toBeVisible()
  // Picking other photos to download needs the whole album again.
  await page.getByRole('button', { name: /^Chọn ảnh khác để tải/ }).click()
  await expect(page.getByRole('checkbox')).toHaveCount(12)
})
