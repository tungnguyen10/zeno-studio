import { expect, test, type Page, type Route } from '@playwright/test'

const albumId = '11111111-1111-4111-8111-111111111111'
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000"><rect width="800" height="1000" fill="#cfd8c8"/></svg>'
const id = (index: number) => `22222222-2222-4222-8222-${String(index).padStart(12, '0')}`
const name = (index: number) => `IMG_${index}.jpg`
const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

interface Options { total?: number; chosen?: number[]; status?: 'PUBLISHED' | 'FINALIZED'; max?: number | null }

/** An album served in pages, with notes. The server's cursor is the index of the next photo. */
async function mockAlbum(page: Page, { total = 12, chosen = [0, 1], status = 'PUBLISHED', max = 8 }: Options = {}) {
  const selected = new Set(chosen.map(id))
  const server = { status: status as string, noteGate: Promise.resolve(), notes: new Map<string, { body: string; version: number }>(), notePuts: [] as string[], notePutStatus: 200, noteDelay: 0, pages: [] as string[] }
  const photo = (index: number) => ({ id: id(index), sourceFileId: `drive-${index}`, filename: name(index), width: 800, height: 1000, status: 'READY', sortOrder: index, selected: selected.has(id(index)) })
  await page.route('https://drive.google.com/thumbnail**', route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg }))
  await page.route(`**/api/album/${albumId}/**`, async route => {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname
    if (path.endsWith('/access')) return json(route, { album: {
      id: albumId, title: 'Mai & Quang', status: server.status, currentCycle: 1, expiresAt: '2030-01-01T12:00:00Z', joined: true, canJoin: false,
      settings: { limitKind: max === null ? 'unlimited' : 'maximum', limitMin: null, limitMax: max },
    } })
    if (path.endsWith('/photos')) {
      const filter = url.searchParams.get('filter') ?? 'all'
      const limit = Number(url.searchParams.get('limit'))
      const from = Number(url.searchParams.get('cursor') ?? 0)
      server.pages.push(`${filter}:${from}`)
      const indices = filter === 'all' ? Array.from({ length: total }, (_, index) => index) : [...chosen]
      const next = from + limit < indices.length ? String(from + limit) : null
      return json(route, { items: indices.slice(from, from + limit).map(photo), nextCursor: next, total, selectedCount: selected.size })
    }
    if (path.endsWith('/selection')) return json(route, { version: 0, selectedPhotoIds: [...selected] })
    if (path.includes('/selection/')) {
      const photoId = path.split('/').at(-1)!
      const wanted = (request.postDataJSON() as { selected: boolean }).selected
      if (wanted) selected.add(photoId)
      else selected.delete(photoId)
      return json(route, { status: 'saved', cycle: 1, changed: true, version: 1, selected: wanted, count: selected.size })
    }
    if (path.endsWith('/notes')) return json(route, { notes: [] })
    if (path.endsWith('/image')) return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg })
    if (path.includes('/notes/')) {
      const photoId = path.split('/').at(-1)!
      const note = server.notes.get(photoId) ?? { body: '', version: 0 }
      if (request.method() === 'GET') return json(route, note)
      const { text } = request.postDataJSON() as { text: string }
      server.notePuts.push(text)
      await new Promise(resolve => setTimeout(resolve, server.noteDelay))
      await server.noteGate
      // As the server does once the studio has finalized.
      if (server.status !== 'PUBLISHED') return json(route, {}, 409)
      if (server.notePutStatus !== 200) return json(route, {}, server.notePutStatus)
      const saved = { body: text, version: note.version + 1 }
      server.notes.set(photoId, saved)
      return json(route, { status: 'saved', cycle: 1, changed: true, ...saved })
    }
    return json(route, null)
  })
  return server
}

const viewer = (page: Page) => page.getByRole('dialog')
const strip = (page: Page) => page.getByRole('group', { name: 'Các ảnh khác' })
const thumbnail = (page: Page, index: number) => strip(page).getByRole('button', { name: new RegExp(`^Xem ${name(index).replace('.', '\\.')}( \\(đã chọn\\))?$`) })
const noteField = (page: Page) => page.getByLabel('Bạn muốn chỉnh gì?')

const sheetHeading = (page: Page) => page.getByRole('heading', { name: 'Bạn muốn chỉnh gì?' })
const sheetButton = (page: Page) => page.getByRole('button', { name: /^(Thêm|Sửa) ghi chú/ })
const heartButton = (page: Page) => page.getByRole('complementary').locator('button[aria-pressed]')
const SAVING = 'Đang lưu ghi chú…'

async function openSheet(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 })
  await openPhoto(page)
  await sheetButton(page).click()
  await expect(noteField(page)).toBeEditable()
}

/** A keyboard the test can raise: `window.visualViewport` replaced before the app starts. */
const fakeViewport = (page: Page) => page.addInitScript(() => {
  const state = { keyboard: 0, offsetTop: 0, listeners: new Set<string>(), count: 0 }
  class Viewport extends EventTarget {
    scale = 1
    get height() { return window.innerHeight - state.keyboard }
    get offsetTop() { return state.offsetTop }
    addEventListener(type: string, listener: EventListener) { state.count++; super.addEventListener(type, listener) }
    removeEventListener(type: string, listener: EventListener) { state.count--; super.removeEventListener(type, listener) }
  }
  const viewport = new Viewport()
  Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => viewport })
  Object.assign(window, { __keyboard: (height: number, offsetTop = 0, type = 'resize') => { state.keyboard = height; state.offsetTop = offsetTop; viewport.dispatchEvent(new Event(type)) }, __listeners: () => state.count })
})
const keyboard = (page: Page, height: number, offsetTop = 0, type = 'resize') => page.evaluate(([h, o, t]) => (window as unknown as { __keyboard: (h: number, o: number, t: string) => void }).__keyboard(h as number, o as number, t as string), [height, offsetTop, type])
const listeners = (page: Page) => page.evaluate(() => (window as unknown as { __listeners: () => number }).__listeners())
const sheetBottom = (page: Page) => page.locator('#focus-note-panel').evaluate(element => Math.round(element.getBoundingClientRect().bottom))

async function openPhoto(page: Page, index = 0) {
  await page.goto(`/album/${albumId}`)
  await page.getByRole('button', { name: `Mở ảnh ${name(index)}`, exact: true }).click()
}

test('a filmstrip photo opens, after the unsaved note is saved', async ({ page }) => {
  const server = await mockAlbum(page)
  server.noteDelay = 400
  await openPhoto(page)
  await expect(thumbnail(page, 0)).toHaveAttribute('aria-current', 'true')
  await expect(thumbnail(page, 1)).toHaveAccessibleName('Xem IMG_1.jpg (đã chọn)')
  await noteField(page).fill('Sáng hơn')
  await thumbnail(page, 4).click()
  await expect(page.getByRole('dialog', { name: name(4) })).toBeVisible()
  expect(server.notes.get(id(0))?.body).toBe('Sáng hơn')
  await expect(thumbnail(page, 4)).toHaveAttribute('aria-current', 'true')
})

test('a failed save keeps the customer on the photo when a filmstrip photo is tapped', async ({ page }) => {
  const server = await mockAlbum(page)
  server.notePutStatus = 500
  await openPhoto(page)
  await noteField(page).fill('Sáng hơn')
  await thumbnail(page, 1).click()
  await expect(page.getByText('Chưa lưu được ghi chú.', { exact: false })).toBeVisible()
  await expect(page.getByRole('dialog', { name: name(0) })).toBeVisible()
  await expect(noteField(page)).toHaveValue('Sáng hơn')
})

test('the filmstrip draws only nearby photos of 10,000 and asks for the next page', async ({ page }) => {
  const server = await mockAlbum(page, { total: 10_000, chosen: [] })
  await openPhoto(page)
  await expect(viewer(page).getByText('1 / 10000')).toBeVisible()
  await expect(thumbnail(page, 0)).toBeVisible()
  expect(await strip(page).getByRole('button').count()).toBeLessThan(50)
  // The first page holds 48 photos; scrolling to its end brings the next one.
  await strip(page).evaluate(element => { element.scrollLeft = element.scrollWidth })
  await expect.poll(() => server.pages).toContain('all:48')
  // To a fixed place rather than the end: the wall behind pages the same list, so more may have loaded.
  await expect.poll(() => strip(page).evaluate(element => element.scrollWidth)).toBeGreaterThan(168 * 51)
  await strip(page).evaluate(element => { element.scrollLeft = 150 * 51 })
  await expect(thumbnail(page, 150)).toBeVisible()
  await expect(thumbnail(page, 0)).toHaveCount(0)
  expect(await strip(page).getByRole('button').count()).toBeLessThan(50)
  await thumbnail(page, 150).click()
  await expect(page.getByRole('dialog', { name: name(150) })).toBeVisible()
  await expect(viewer(page).getByText('151 / 10000')).toBeVisible()
})

test('the filmstrip follows the list the photo was opened from', async ({ page }) => {
  await mockAlbum(page, { chosen: [2, 5, 7] })
  await page.goto(`/album/${albumId}`)
  await page.getByRole('button', { name: /^Ảnh bạn chọn/ }).click()
  await page.getByRole('region', { name: 'Ảnh bạn chọn', exact: true }).getByRole('button', { name: `Mở ảnh ${name(5)}`, exact: true }).click()
  await expect(strip(page).getByRole('button')).toHaveCount(3)
  await expect(thumbnail(page, 5)).toHaveAttribute('aria-current', 'true')
})

test('tapping a suggestion writes it into the note, which saves itself', async ({ page }) => {
  const server = await mockAlbum(page)
  await openPhoto(page)
  await expect(noteField(page)).toBeEditable()
  for (const chip of ['Làm sáng', 'Làm mịn da', 'Xóa người thừa', 'Cắt cận hơn']) await expect(page.getByRole('button', { name: chip })).toBeVisible()
  await page.getByRole('button', { name: 'Làm sáng' }).click()
  await expect(noteField(page)).toHaveValue('Làm sáng')
  await expect(page.getByText('Đã lưu ghi chú')).toBeVisible()
  await page.getByRole('button', { name: 'Cắt cận hơn' }).click()
  await page.getByRole('button', { name: 'Làm sáng' }).click()
  await expect(noteField(page)).toHaveValue('Làm sáng\nCắt cận hơn')
  await expect.poll(() => server.notePuts.at(-1)).toBe('Làm sáng\nCắt cận hơn')
})

for (const viewport of [{ width: 390, height: 844 }, { width: 320, height: 568 }]) {
  test(`on a ${viewport.width} px phone the note is a sheet and the buttons are large`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await mockAlbum(page)
    await openPhoto(page)
    const heart = viewer(page).getByRole('button', { name: 'Đã chọn', exact: true })
    expect((await heart.boundingBox())!.height).toBeGreaterThanOrEqual(56)
    expect((await thumbnail(page, 0).boundingBox())!.width).toBeGreaterThanOrEqual(44)
    await expect(noteField(page)).toBeHidden()
    const add = page.getByRole('button', { name: 'Thêm ghi chú' })
    await add.click()
    // The heading takes the focus, so no keyboard comes up over the suggestions.
    await expect(sheetHeading(page)).toBeFocused()
    await expect(noteField(page)).not.toBeFocused()
    const chip = page.getByRole('button', { name: 'Làm mịn da' })
    expect((await chip.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await chip.click()
    await expect(page.getByText('Đã lưu ghi chú')).toBeVisible()
    await page.getByRole('button', { name: 'Đóng ghi chú' }).click()
    await expect(noteField(page)).toBeHidden()
    const edit = page.getByRole('button', { name: 'Sửa ghi chú' })
    await expect(edit).toBeFocused()
    expect((await edit.boundingBox())!.height).toBeGreaterThanOrEqual(56)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  })

  test(`on a ${viewport.width} px phone an unchosen photo says to choose it first`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await mockAlbum(page)
    await openPhoto(page, 3)
    await expect(page.getByText('Chọn ảnh này để ghi chú cần chỉnh sửa.')).toBeVisible()
    await expect(page.getByRole('button', { name: /ghi chú/ })).toHaveCount(0)
    const choose = viewer(page).getByRole('button', { name: 'Chọn ảnh', exact: true })
    expect((await choose.boundingBox())!.height).toBeGreaterThanOrEqual(56)
    await choose.click()
    await expect(page.getByRole('button', { name: 'Thêm ghi chú' })).toBeVisible()
  })
}

test('the finalized viewer has the final set in its filmstrip', async ({ page }) => {
  await mockAlbum(page, { status: 'FINALIZED', chosen: [2, 5, 7] })
  await page.goto(`/album/${albumId}`)
  await page.getByRole('button', { name: `Mở ảnh ${name(2)}`, exact: true }).click()
  await thumbnail(page, 7).click()
  await expect(page.getByRole('dialog', { name: name(7) })).toBeVisible()
  await expect(viewer(page).getByText('3 / 3')).toBeVisible()
})

test('on a computer the panel shows the count and Review leads to the picks', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await mockAlbum(page, { chosen: [2, 5] })
  await openPhoto(page, 2)
  const panel = page.getByRole('complementary')
  await expect(panel.getByText('2/8 ảnh đã chọn')).toBeVisible()
  await noteField(page).fill('Sáng hơn')
  await panel.getByRole('button', { name: 'Xem lại' }).click()
  await expect(viewer(page)).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 1, name: 'Ảnh bạn chọn' })).toBeVisible()
})

test('the sheet stays above the keyboard, moving by transform, and lets go of the viewport when closed', async ({ page }) => {
  await fakeViewport(page)
  await mockAlbum(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await openPhoto(page)
  const before = await listeners(page)
  await sheetButton(page).click()
  await noteField(page).click()
  await expect.poll(() => sheetBottom(page)).toBe(844)
  await keyboard(page, 340)
  await expect.poll(() => sheetBottom(page)).toBe(504)
  expect(await page.locator('#focus-note-panel').evaluate(element => [getComputedStyle(element).transform !== 'none', getComputedStyle(element).bottom])).toEqual([true, '0px'])
  await expect(noteField(page)).toBeInViewport({ ratio: 1 })
  expect((await noteField(page).boundingBox())!.y).toBeGreaterThanOrEqual(0)
  // The browser scrolled the page under the keyboard.
  await keyboard(page, 340, 60, 'scroll')
  await expect.poll(() => sheetBottom(page)).toBe(564)
  await keyboard(page, 0)
  await expect.poll(() => sheetBottom(page)).toBe(844)
  await page.getByRole('button', { name: 'Đóng ghi chú' }).click()
  expect(await listeners(page)).toBe(before)
  await sheetButton(page).click()
  await page.getByRole('button', { name: 'Đóng ảnh' }).click()
  await expect(viewer(page)).toHaveCount(0)
  expect(await listeners(page)).toBe(before)
})

test('without visualViewport the sheet stays at the bottom', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => undefined }))
  await mockAlbum(page)
  await openSheet(page)
  await noteField(page).click()
  await expect.poll(() => sheetBottom(page)).toBe(844)
})

test('closing the sheet saves at once, and the next photo does not bring it back', async ({ page }) => {
  const server = await mockAlbum(page)
  server.noteDelay = 1500
  await openSheet(page)
  await noteField(page).fill('Sáng hơn')
  await page.getByRole('button', { name: 'Đóng ghi chú' }).click()
  await expect.poll(() => server.notePuts, { timeout: 500 }).toEqual(['Sáng hơn'])
  await page.getByRole('button', { name: 'Ảnh tiếp theo' }).click()
  // Still saving: the message says why the photo has not moved, and the sheet stays down.
  await expect(page.getByRole('status').filter({ hasText: SAVING, visible: true })).toBeVisible()
  await expect(noteField(page)).toBeHidden()
  await expect(page.getByRole('dialog', { name: name(1) })).toBeVisible()
  await expect(noteField(page)).toBeHidden()
  await expect(page.getByRole('status').filter({ hasText: SAVING, visible: true })).toHaveCount(0)
})

test('the sheet comes back when the save made on closing it fails', async ({ page }) => {
  const server = await mockAlbum(page)
  server.notePutStatus = 500
  await openSheet(page)
  await noteField(page).fill('Sáng hơn')
  await page.getByRole('button', { name: 'Đóng ghi chú' }).click()
  await expect(page.getByText('Chưa lưu được ghi chú.', { exact: false })).toBeVisible()
  await expect(noteField(page)).toHaveValue('Sáng hơn')
})

for (const how of ['Escape', 'Back'] as const) {
  test(`${how} closes the note sheet first and the photo next`, async ({ page }) => {
    const server = await mockAlbum(page)
    await openSheet(page)
    await noteField(page).fill('Sáng hơn')
    const leave = () => how === 'Escape' ? page.keyboard.press('Escape') : page.goBack()
    await leave()
    await expect(noteField(page)).toBeHidden()
    await expect(page.getByRole('dialog', { name: name(0) })).toBeVisible()
    await expect(sheetButton(page)).toBeFocused()
    await expect.poll(() => server.notePuts).toEqual(['Sáng hơn'])
    await leave()
    await expect(viewer(page)).toHaveCount(0)
    await expect(page).toHaveURL(new RegExp(`/album/${albumId}$`))
  })
}

test('the heart and the filmstrip under the open sheet cannot take the focus', async ({ page }) => {
  await mockAlbum(page)
  await openSheet(page)
  for (const hidden of [heartButton(page), thumbnail(page, 1)]) {
    await hidden.evaluate((element: HTMLElement) => element.focus())
    await expect(hidden).not.toBeFocused()
  }
  await page.getByRole('button', { name: 'Đóng ghi chú' }).click()
  for (const shown of [heartButton(page), thumbnail(page, 1)]) {
    await shown.focus()
    await expect(shown).toBeFocused()
  }
})

test('rotating to portrait while typing keeps the field on screen', async ({ page }) => {
  await mockAlbum(page)
  await page.setViewportSize({ width: 844, height: 390 })
  await openPhoto(page)
  await noteField(page).click()
  await noteField(page).pressSequentially('Sáng')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(noteField(page)).toBeVisible()
  await expect(noteField(page)).toBeFocused()
})

for (const [width, shown] of [[1440, true], [640, true], [390, false]] as const) {
  test(`at ${width} px the filename is ${shown ? 'shown under the counter' : 'for screen readers only'}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await mockAlbum(page)
    await openPhoto(page)
    const heading = viewer(page).getByRole('heading', { name: name(0) })
    await expect(heading).toBeAttached()
    const box = (await heading.boundingBox())!
    expect(box.width > 1 && box.height > 1).toBe(shown)
  })
}

test('a failed strip thumbnail leaves the wall tile alone', async ({ page }) => {
  await mockAlbum(page)
  await page.route('https://drive.google.com/thumbnail**', route => route.request().url().endsWith('sz=w160') ? route.abort() : route.fallback())
  await openPhoto(page)
  await expect(thumbnail(page, 0).locator('img')).toHaveAttribute('src', /\/image\?variant=thumbnail$/)
  await expect(page.locator(`main img[alt="${name(0)}"]`)).toHaveAttribute('src', /drive\.google\.com/)
})

test('a thumbnail failing in the wall and the strip still goes through the proxy', async ({ page }) => {
  await mockAlbum(page)
  // Neither direct request answers: both failures are delivered in the same tick.
  await page.route('https://drive.google.com/thumbnail**', () => {})
  await openPhoto(page)
  await expect(thumbnail(page, 0)).toBeVisible()
  await page.evaluate(filename => {
    for (const image of [document.querySelector(`main img[alt="${filename}"]`)!, document.querySelector('[aria-current="true"] img')!]) image.dispatchEvent(new Event('error'))
  }, name(0))
  await expect(page.locator(`main img[alt="${name(0)}"]`)).toHaveAttribute('src', /\/image\?variant=thumbnail$/)
  await expect(thumbnail(page, 0).locator('img')).toHaveAttribute('src', /\/image\?variant=thumbnail$/)
})

test('a suggestion tapped while a save is running is saved after it', async ({ page }) => {
  const server = await mockAlbum(page)
  let release = () => {}
  server.noteGate = new Promise<void>(resolve => { release = resolve })
  await openSheet(page)
  await page.getByRole('button', { name: 'Làm sáng' }).click()
  await expect.poll(() => server.notePuts.length).toBe(1)
  await page.getByRole('button', { name: 'Cắt cận hơn' }).click()
  await expect(noteField(page)).toHaveValue('Làm sáng\nCắt cận hơn')
  release()
  await expect(page.getByText('Đã lưu ghi chú')).toBeVisible()
  expect(server.notes.get(id(0))?.body).toBe('Làm sáng\nCắt cận hơn')
  await expect(page.getByText('Ghi chú này vừa được sửa ở thiết bị khác')).toHaveCount(0)
})

test('the studio finalizing with the sheet open keeps the suggested note readable', async ({ page }) => {
  const server = await mockAlbum(page)
  await openSheet(page)
  server.status = 'FINALIZED'
  await page.getByRole('button', { name: 'Làm sáng' }).click()
  await expect(page.getByText('Ghi chú này chưa được lưu vì', { exact: false })).toBeVisible()
  await expect(noteField(page)).toHaveValue('Làm sáng')
  await expect(noteField(page)).not.toBeEditable()
  await expect(page.getByRole('button', { name: 'Sao chép' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Cắt cận hơn' })).toHaveCount(0)
})

test('a scroll event arriving after the viewer closed is harmless', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await mockAlbum(page)
  await openPhoto(page)
  await expect(thumbnail(page, 0)).toBeVisible()
  const element = await strip(page).elementHandle()
  await page.getByRole('button', { name: 'Đóng ảnh' }).click()
  await expect(viewer(page)).toHaveCount(0)
  // WebKit delivers a queued scroll to the strip after it has gone.
  await element!.dispatchEvent('scroll')
  await page.waitForTimeout(200)
  expect(errors).toEqual([])
})

test('closing the note sheet on a save that already failed keeps the flag on the note button', async ({ page }) => {
  const server = await mockAlbum(page)
  server.notePutStatus = 500
  await openSheet(page)
  await noteField(page).fill('Sáng hơn')
  await expect(page.getByText('Chưa lưu được ghi chú.', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Đóng ghi chú' }).click()
  await expect(noteField(page)).toBeHidden()
  await expect(sheetButton(page)).toHaveAccessibleName(/Ghi chú chưa được lưu/)
  expect(server.notes.size).toBe(0)
})
