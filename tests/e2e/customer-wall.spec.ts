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
  /** The studio's final set; it may differ from the customer's live list. */
  final?: number[]
  downloads?: ('single' | 'selected' | 'all')[]
  /** The participant has not joined yet and the first attempt fails. */
  joinFails?: boolean
}

const json = (route: Route, body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })

/** A small album whose server keeps the selection and the final set, and applies the limit and the filters like the real one. */
async function mockAlbum(page: Page, { total = 12, max = 8, status: startStatus = 'PUBLISHED', chosen = [], noted = [], final = chosen, downloads = [], joinFails = false }: Options = {}) {
  const selected = new Set(chosen.map(id))
  let finalSet = new Set(final.map(id))
  let status: string = startStatus
  let cycle = 1
  const faults = { selectionRead: false, conflict: false }
  let hold: Promise<void> | null = null
  let holdSelection: Promise<void> | null = null
  let holdFinalSet: Promise<void> | null = null
  let joined = !joinFails
  let joinAttempts = 0
  const requests: string[] = []
  let version = 0
  const photo = (index: number) => ({ id: id(index), sourceFileId: `drive-${index}`, filename: name(index), width: index % 3 === 0 ? 1500 : 800, height: 1000, status: 'READY', sortOrder: index, selected: selected.has(id(index)) })
  await page.route('https://drive.google.com/thumbnail**', route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg }))
  await page.route(`**/api/album/${albumId}/**`, async route => {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname
    if (path.endsWith('/access')) return json(route, { album: {
      id: albumId, title: 'Mai & Quang', status, currentCycle: cycle, expiresAt: '2030-01-01T12:00:00Z', joined, canJoin: !joined,
      settings: { limitKind: max === null ? 'unlimited' : 'maximum', limitMin: null, limitMax: max },
      download: {
        canSingle: downloads.includes('single'), canSelected: downloads.includes('selected'), canAll: downloads.includes('all'),
        reason: downloads.length ? null : 'disabled', selectedSource: !downloads.length ? null : status === 'PUBLISHED' ? 'live' : 'snapshot',
        // As on the server: nothing is counted only when no download at all is allowed.
        selectedCount: !downloads.length ? 0 : status === 'PUBLISHED' ? selected.size : finalSet.size,
      },
    } })
    if (path.endsWith('/join')) {
      if (!joinAttempts++) return route.fulfill({ status: 500, contentType: 'application/json', body: '{}' })
      joined = true
      return json(route, {})
    }
    const all = Array.from({ length: total }, (_, index) => photo(index))
    if (path.endsWith('/photos')) {
      const filter = url.searchParams.get('filter') ?? 'all'
      requests.push(filter)
      if (filter === 'final') {
        if (holdFinalSet) await holdFinalSet
        if (status === 'PUBLISHED') return route.fulfill({ status: 409, contentType: 'application/json', body: '{"data":{"code":"selection.notFinalized"}}' })
        const items = all.filter(item => finalSet.has(item.id)).map(item => ({ ...item, selected: true }))
        return json(route, { items, nextCursor: null, total, selectedCount: finalSet.size })
      }
      return json(route, { items: filter === 'selected' ? all.filter(item => item.selected) : all, nextCursor: null, total, selectedCount: selected.size })
    }
    if (path.endsWith('/selection')) {
      if (holdSelection) await holdSelection
      if (faults.selectionRead) { faults.selectionRead = false; return route.fulfill({ status: 500, contentType: 'application/json', body: '{}' }) }
      if (status !== 'PUBLISHED') return route.fulfill({ status: 409, contentType: 'application/json', body: '{"data":{"code":"selection.closed"}}' })
      return json(route, { version, selectedPhotoIds: [...selected] })
    }
    if (path.includes('/selection/')) {
      const photoId = path.split('/').at(-1)!
      const wanted = (request.postDataJSON() as { selected: boolean }).selected
      if (hold) await hold
      if (faults.conflict) return json(route, { status: 'conflict', cycle, changed: false, version, selected: selected.has(photoId), count: selected.size })
      if (wanted && max !== null && selected.size >= max) return json(route, { status: 'limit_reached', cycle, changed: false, version, selected: false, count: selected.size })
      if (wanted) selected.add(photoId)
      else selected.delete(photoId)
      return json(route, { status: 'saved', cycle, changed: true, version: ++version, selected: wanted, count: selected.size })
    }
    if (path.endsWith('/notes')) return json(route, { notes: noted.map(index => ({ photoId: id(index), body: 'Sáng hơn' })) })
    if (path.includes('/image')) return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg })
    if (path.endsWith('/download/plan')) return json(route, { kind: 'selected', cycle: 1, totalFiles: selected.size, totalBytes: 3, unavailable: [], parts: [] })
    return json(route, null)
  })
  const gate = () => {
    let release = () => {}
    const wait = new Promise<void>(resolve => { release = resolve })
    return { wait, release }
  }
  return {
    requests, selected, faults,
    finalize(indices: number[]) { status = 'FINALIZED'; finalSet = new Set(indices.map(id)) },
    reopen() { status = 'PUBLISHED'; cycle++ },
    holdSaves() { const next = gate(); hold = next.wait; return next.release },
    holdReads() { const next = gate(); holdSelection = next.wait; return next.release },
    holdFinal() { const next = gate(); holdFinalSet = next.wait; return next.release },
  }
}

const open = (page: Page) => page.goto(`/album/${albumId}`)
const dock = (page: Page) => page.getByRole('region', { name: 'Lựa chọn của bạn' })
const heart = (page: Page, index: number) => page.getByRole('button', { name: new RegExp(`^(Chọn|Bỏ chọn) ${name(index).replace('.', '\\.')}$`) })
const picks = (page: Page) => page.getByRole('region', { name: 'Ảnh bạn chọn', exact: true })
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

test('the dock counts hearts against the limit and Review opens the picks', async ({ page }) => {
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
  await expect(page.getByRole('button', { name: 'Ảnh bạn chọn 2' })).toBeVisible()
  await dock(page).getByRole('button', { name: 'Xem lại' }).click()
  await expect(picks(page).getByRole('listitem')).toHaveCount(2)
  expect(server.requests.at(-1)).toBe('selected')
  await picks(page).getByRole('button', { name: 'Tất cả ảnh' }).click()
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

const items = (page: Page) => page.getByRole('list', { name: 'Ảnh trong album' }).getByRole('listitem')
const names = async (page: Page) => (await items(page).getByRole('button', { name: /^Mở ảnh / }).evaluateAll(buttons => buttons.map(button => button.getAttribute('aria-label')!.replace('Mở ảnh ', ''))))
const title = (page: Page) => page.getByRole('main').getByRole('heading', { level: 1 })
const tab = (page: Page, label: string | RegExp) => page.getByRole('group', { name: 'Ảnh đang xem' }).getByRole('button', { name: label })
const FINAL_TAB = 'Ảnh đã chốt 3'

/** Shows the final set of three, IMG_1, IMG_5 and IMG_7, under the album's name. */
async function expectFinalSet(page: Page) {
  await expect(title(page)).toHaveText('3 ảnh đã chốt của bạn')
  await expect(page.getByText('Mai & Quang', { exact: true })).toBeVisible()
  await expect(tab(page, FINAL_TAB)).toHaveAttribute('aria-pressed', 'true')
  await expect(items(page)).toHaveCount(3)
  expect(await names(page)).toEqual([name(1), name(5), name(7)])
}

/** Every photo, and no claim that they are all final. */
async function expectWholeAlbum(page: Page) {
  await expect(tab(page, 'Tất cả ảnh')).toHaveAttribute('aria-pressed', 'true')
  await expect(title(page)).toHaveText('Mai & Quang')
  await expect(items(page).nth(11)).toBeVisible()
}

async function pickOtherPhotos(page: Page) {
  await page.getByRole('button', { name: /^Tải (xuống|3 ảnh)$/ }).click()
  await page.getByRole('button', { name: /^Chọn ảnh khác để tải/ }).click()
}

test('a finalized album shows the studio’s final set, not the customer’s live list', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const server = await mockAlbum(page, { status: 'FINALIZED', chosen: [0, 1], final: [1, 5, 7], downloads: ['selected'] })
  await open(page)
  await expectFinalSet(page)
  expect(server.requests).toEqual(['final'])
  await expect(page.getByText('Studio đã chốt bộ ảnh này.', { exact: false })).toContainText('1 tháng 1, 2030')
  await page.getByRole('button', { name: `Mở ảnh ${name(5)}` }).click()
  await expect(page.getByRole('dialog').getByText('2 / 3')).toBeVisible()
  await page.getByRole('button', { name: 'Đóng ảnh' }).click()
  await expect(dock(page)).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^(Chọn|Bỏ chọn) / })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Tải xuống' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Tải 3 ảnh' }).click()
  await expect(page.getByRole('dialog', { name: 'Tải ảnh gốc' })).toBeVisible()
})

for (const downloads of [['all'], ['single'], []] as const) {
  test(`a finalized album keeps every photo and the layout control reachable with downloads: ${downloads[0] ?? 'off'}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await mockAlbum(page, { status: 'FINALIZED', chosen: [0, 1], final: [1, 5, 7], downloads: [...downloads] })
    await open(page)
    // Also with downloads off, the number is the final set's, not the live list's.
    await expectFinalSet(page)
    expect(await pressedLayout(page)).toBe('So le')
    await tab(page, 'Tất cả ảnh').click()
    await expectWholeAlbum(page)
    await expect(tab(page, FINAL_TAB)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Tải xuống' })).toHaveCount(downloads[0] === 'all' ? 1 : 0)
    await page.getByRole('button', { name: `Mở ảnh ${name(0)}`, exact: true }).click()
    await expect(page.getByRole('dialog').getByText('1 / 12')).toBeVisible()
    await expect(page.getByRole('button', { name: `Tải ảnh gốc ${name(0)}` })).toHaveCount(downloads[0] === 'single' ? 1 : 0)
    await page.getByRole('button', { name: 'Đóng ảnh' }).click()
    await tab(page, FINAL_TAB).click()
    await expectFinalSet(page)
  })
}

test('picking other photos to download shows the whole album, with a way back', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await mockAlbum(page, { status: 'FINALIZED', chosen: [0, 1], final: [1, 5, 7], downloads: ['selected'] })
  await open(page)
  await expectFinalSet(page)
  await pickOtherPhotos(page)
  await expectWholeAlbum(page)
  await expect(page.getByRole('checkbox')).toHaveCount(12)
  await tab(page, FINAL_TAB).click()
  await expectFinalSet(page)
  await expect(page.getByRole('checkbox')).toHaveCount(0)
})

for (const from of ['Tất cả ảnh', 'Ảnh bạn chọn'] as const) {
  test(`the studio finalizing while "${from}" is open switches to the final set`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    const server = await mockAlbum(page, { chosen: [0, 1], downloads: ['selected'] })
    await open(page)
    await expect(dock(page)).toContainText('2/8 ảnh đã chọn')
    if (from === 'Ảnh bạn chọn') {
      await tab(page, /^Ảnh bạn chọn/).click()
      await expect(picks(page).getByRole('listitem')).toHaveCount(2)
    }
    server.finalize([1, 5, 7])
    await expect(title(page)).toHaveText('3 ảnh đã chốt của bạn', { timeout: 10_000 })
    await expectFinalSet(page)
    await expect(dock(page)).toHaveCount(0)
    await expect(page.getByRole('button', { name: /^(Chọn|Bỏ chọn) / })).toHaveCount(0)
  })
}

test('the studio finalizing during a basket pick keeps the whole album and the basket', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const server = await mockAlbum(page, { chosen: [0, 1], downloads: ['selected'] })
  await open(page)
  await expect(dock(page)).toContainText('2/8 ảnh đã chọn')
  await pickOtherPhotos(page)
  await page.getByRole('checkbox', { name: `Tải ${name(3)}` }).check()
  server.finalize([1, 5, 7])
  await expect(tab(page, FINAL_TAB)).toBeVisible({ timeout: 10_000 })
  await expectWholeAlbum(page)
  await expect(page.getByRole('checkbox', { name: `Tải ${name(3)}` })).toBeChecked()
  await expect(dock(page)).toHaveCount(0)
  await tab(page, FINAL_TAB).click()
  await expectFinalSet(page)
})

test('a reopened album shows all photos even when the picks cannot be read yet', async ({ page }) => {
  const server = await mockAlbum(page, { status: 'FINALIZED', chosen: [1, 5, 7] })
  await open(page)
  await expectFinalSet(page)
  server.faults.selectionRead = true
  server.reopen()
  await expect(items(page).nth(11)).toBeVisible({ timeout: 10_000 })
  await expect(dock(page)).toContainText('3/8 ảnh đã chọn', { timeout: 10_000 })
})

test('leaving the picks while a heart is still saving does not bring them back', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const server = await mockAlbum(page)
  await open(page)
  await expect(tile(page, 0)).toBeVisible()
  const release = server.holdSaves()
  await heart(page, 0).click()
  await tab(page, /^Ảnh bạn chọn/).click()
  await picks(page).getByRole('button', { name: 'Tất cả ảnh' }).click()
  const saved = page.waitForResponse(response => response.url().includes('/selection/'))
  release()
  await saved
  await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 200)))
  await expect(picks(page)).toHaveCount(0)
  await expect(tab(page, 'Tất cả ảnh')).toHaveAttribute('aria-pressed', 'true')
  expect(server.requests).toEqual(['all'])
})

test('Review stays in place and focused while the picks are read again', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const server = await mockAlbum(page, { chosen: [0, 1] })
  await open(page)
  const review = dock(page).getByRole('button', { name: 'Xem lại' })
  await expect(dock(page)).toContainText('2/8 ảnh đã chọn')
  server.faults.conflict = true
  const release = server.holdReads()
  await review.focus()
  // Without moving focus, as a second device's change would.
  await heart(page, 2).dispatchEvent('click')
  await expect(heart(page, 2)).toBeDisabled()
  await expect(review).toBeFocused()
  release()
  await expect(heart(page, 2)).toBeEnabled()
  await expect(review).toBeFocused()
})

test('the basket button and the limit message never cover the last photo at 320×568', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await mockAlbum(page, { chosen: [0, 1, 2, 3, 4, 5, 6, 7], downloads: ['selected'] })
  await open(page)
  await expect(dock(page)).toContainText('8/8 ảnh đã chọn')
  await pickOtherPhotos(page)
  await page.getByRole('checkbox', { name: `Tải ${name(0)}` }).check()
  const basket = page.getByRole('button', { name: '1 ảnh trong giỏ tải' })
  await expect(basket).toBeVisible()
  await heart(page, 8).click()
  await expect(dock(page).getByRole('status')).toContainText('Đã chọn đủ 8 ảnh.')
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await expect(heart(page, 11)).toBeVisible()
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  const last = (await heart(page, 11).boundingBox())!
  expect(last.y + last.height).toBeLessThanOrEqual((await basket.boundingBox())!.y)
})

test('the heart moves only its transform and opacity', async ({ page }) => {
  await mockAlbum(page)
  await open(page)
  const properties = await heart(page, 0).evaluate(button => getComputedStyle(button).transitionProperty)
  expect(properties.split(', ').filter(property => !['transform', 'translate', 'scale', 'rotate', 'opacity'].includes(property))).toEqual([])
})

test('an empty final set has its own empty text', async ({ page }) => {
  await mockAlbum(page, { status: 'FINALIZED', chosen: [0], final: [] })
  await open(page)
  await expect(page.getByText('Studio chưa đưa ảnh nào vào bộ ảnh đã chốt.')).toBeVisible()
  await expect(page.getByText('Album chưa có ảnh có thể hiển thị.')).toHaveCount(0)
})

test('the basket button opens the basket after going back to the final photos', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await mockAlbum(page, { status: 'FINALIZED', chosen: [0, 1], final: [1, 5, 7], downloads: ['selected'] })
  await open(page)
  await expectFinalSet(page)
  await pickOtherPhotos(page)
  await page.getByRole('checkbox', { name: `Tải ${name(3)}` }).check()
  await tab(page, FINAL_TAB).click()
  await expectFinalSet(page)
  await page.getByRole('button', { name: '1 ảnh trong giỏ tải' }).click()
  const sheet = page.getByRole('dialog', { name: 'Tải ảnh gốc' })
  await expect(sheet.getByRole('button', { name: 'Hủy chọn ảnh tải' })).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Chuẩn bị tải 1 ảnh' })).toBeVisible()
})

test('an empty basket the customer did not ask for does not keep a finalized album off the final set', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const server = await mockAlbum(page, { downloads: ['selected'] })
  await open(page)
  await expect(dock(page)).toContainText('Chạm tim để chọn ảnh')
  // With nothing chosen yet the download sheet starts in basket mode by itself.
  await page.getByRole('button', { name: 'Tải xuống' }).click()
  await page.getByRole('button', { name: 'Đóng tải ảnh' }).click()
  server.finalize([1, 5, 7])
  await expect(tab(page, FINAL_TAB)).toBeVisible({ timeout: 10_000 })
  await expectFinalSet(page)
  await expect(page.getByRole('checkbox')).toHaveCount(0)
})

test('a customer who chose to pick other photos is not moved by finalizing, even with nothing ticked', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const server = await mockAlbum(page, { chosen: [0, 1], downloads: ['selected'] })
  await open(page)
  await expect(dock(page)).toContainText('2/8 ảnh đã chọn')
  await pickOtherPhotos(page)
  server.finalize([1, 5, 7])
  await expect(tab(page, FINAL_TAB)).toBeVisible({ timeout: 10_000 })
  await expectWholeAlbum(page)
  await expect(page.getByRole('checkbox')).toHaveCount(12)
})

test('with downloads off the final tab shows no number until it is known', async ({ page }) => {
  const server = await mockAlbum(page, { chosen: [0, 1] })
  await open(page)
  await expect(dock(page)).toContainText('2/8 ảnh đã chọn')
  // Finalized while open: the tabs are on screen before the final set has answered.
  const release = server.holdFinal()
  server.finalize([1, 5, 7])
  await expect.poll(() => server.requests, { timeout: 10_000 }).toContain('final')
  await expect(tab(page, /^Ảnh đã chốt/)).toHaveText('Ảnh đã chốt')
  release()
  await expect(tab(page, /^Ảnh đã chốt/)).toHaveText('Ảnh đã chốt 3')
})

test('a retried join on a finalized album lands on the final set', async ({ page }) => {
  await mockAlbum(page, { status: 'FINALIZED', chosen: [0, 1], final: [1, 5, 7], joinFails: true })
  await open(page)
  await page.getByRole('button', { name: 'Thử lại' }).click()
  await expectFinalSet(page)
})
