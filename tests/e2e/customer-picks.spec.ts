import { expect, test, type Page, type Route } from '@playwright/test'

const albumId = '11111111-1111-4111-8111-111111111111'
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000"><rect width="800" height="1000" fill="#cfd8c8"/></svg>'
const id = (index: number) => `22222222-2222-4222-8222-${String(index).padStart(12, '0')}`
const name = (index: number) => `IMG_${index}.jpg`

interface Options { total?: number; max?: number | null; kind?: string; min?: number | null; chosen?: number[]; notes?: Record<number, string> }

const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

/** An album whose server keeps picks and notes, checks the version and the limit, and pages the picks. */
async function mockAlbum(page: Page, { total = 12, max = 8, kind, min = null, chosen = [], notes = {} }: Options = {}) {
  const selected = new Set(chosen.map(id))
  const bodies = new Map(Object.entries(notes).map(([index, body]) => [id(Number(index)), { body, version: 1 }]))
  let status = 'PUBLISHED'
  let version = 0
  let saveHold: Promise<void> | null = null
  let noteHold: Promise<void> | null = null
  const server = {
    selected, bodies,
    writes: [] as string[],
    pages: [] as string[],
    faults: { save: 0, notes: 0 },
    finalize() { status = 'FINALIZED' },
    /** What a second device does: the list moves on to a new version. */
    elsewhere(add: number[], remove: number[] = []) {
      for (const index of add) selected.add(id(index))
      for (const index of remove) selected.delete(id(index))
      version++
    },
    holdSaves() { const next = gate(); saveHold = next.wait; return next.release },
    holdNotes() { const next = gate(); noteHold = next.wait; return next.release },
  }
  function gate() {
    let release = () => {}
    const wait = new Promise<void>(resolve => { release = resolve })
    return { wait, release }
  }
  const photo = (index: number) => ({ id: id(index), sourceFileId: `drive-${index}`, filename: name(index), width: 800, height: 1000, status: 'READY', sortOrder: index, selected: selected.has(id(index)) })
  await page.route('https://drive.google.com/thumbnail**', route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg }))
  await page.route(`**/api/album/${albumId}/**`, async route => {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname
    if (request.method() !== 'GET') server.writes.push(`${request.method()} ${path}`)
    if (path.endsWith('/access')) return json(route, { album: {
      id: albumId, title: 'Mai & Quang', status, currentCycle: 1, expiresAt: '2030-01-01T12:00:00Z', joined: true, canJoin: false,
      settings: { limitKind: kind ?? (max === null ? 'unlimited' : 'maximum'), limitMin: min, limitMax: max },
      download: { canSingle: false, canSelected: false, canAll: false, reason: 'disabled', selectedSource: null, selectedCount: 0 },
    } })
    const all = Array.from({ length: total }, (_, index) => photo(index))
    if (path.endsWith('/photos')) {
      const filter = url.searchParams.get('filter') ?? 'all'
      const from = Number(url.searchParams.get('cursor') ?? 0)
      const limit = Number(url.searchParams.get('limit'))
      const items = filter === 'selected' || filter === 'final' ? all.filter(item => item.selected) : all
      server.pages.push(`${filter}:${from}`)
      return json(route, { items: items.slice(from, from + limit), nextCursor: from + limit < items.length ? String(from + limit) : null, total, selectedCount: selected.size })
    }
    if (path.endsWith('/selection')) {
      if (status !== 'PUBLISHED') return json(route, { data: { code: 'selection.closed' } }, 409)
      return json(route, { version, selectedPhotoIds: [...selected] })
    }
    if (path.includes('/selection/')) {
      const photoId = path.split('/').at(-1)!
      const body = request.postDataJSON() as { selected: boolean; expectedVersion: number }
      await saveHold
      if (server.faults.save) { server.faults.save--; return json(route, {}, 500) }
      const answer = (result: string, extra = {}) => json(route, { status: result, cycle: 1, changed: false, version, selected: selected.has(photoId), count: selected.size, ...extra })
      if (body.expectedVersion !== version) return answer('conflict')
      if (body.selected === selected.has(photoId)) return answer('saved')
      if (body.selected && max !== null && selected.size >= max) return answer('limit_reached', { selected: false })
      if (body.selected) selected.add(photoId)
      else selected.delete(photoId)
      version++
      return answer('saved', { changed: true })
    }
    if (path.endsWith('/notes')) {
      if (server.faults.notes) { server.faults.notes--; return json(route, {}, 500) }
      return json(route, { notes: [...bodies].filter(([photoId, note]) => selected.has(photoId) && note.body).map(([photoId, note]) => ({ photoId, body: note.body })) })
    }
    if (path.includes('/notes/')) {
      const photoId = path.split('/').at(-1)!
      const note = bodies.get(photoId) ?? { body: '', version: 0 }
      if (request.method() === 'GET') return json(route, note)
      const { text } = request.postDataJSON() as { text: string }
      await noteHold
      if (status !== 'PUBLISHED') return json(route, { data: { code: 'note.closed' } }, 409)
      const saved = { body: text, version: note.version + 1 }
      bodies.set(photoId, saved)
      return json(route, { status: 'saved', cycle: 1, changed: true, ...saved })
    }
    if (path.includes('/image')) return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg })
    return json(route, null)
  })
  return server
}

test.use({ viewport: { width: 390, height: 844 } })

const open = (page: Page) => page.goto(`/album/${albumId}?token=secret-token`)
const dock = (page: Page) => page.getByRole('region', { name: 'Lựa chọn của bạn' })
const picks = (page: Page) => page.getByRole('region', { name: 'Ảnh bạn chọn', exact: true })
const rows = (page: Page) => picks(page).getByRole('listitem')
const row = (page: Page, index: number) => rows(page).filter({ has: page.locator(`[data-photo="${id(index)}"]`) })
const remove = (page: Page, index: number) => picks(page).getByRole('button', { name: `Bỏ ảnh: ${name(index)}`, exact: true })
const undo = (page: Page, index: number) => picks(page).getByRole('button', { name: `Hoàn tác bỏ ảnh ${name(index)}`, exact: true })
const thumb = (page: Page, index: number) => picks(page).getByRole('button', { name: `Mở ảnh ${name(index)}`, exact: true })
const editNote = (page: Page, index: number) => picks(page).getByRole('button', { name: new RegExp(`^(Thêm|Sửa) ghi chú: ${name(index).replace('.', '\\.')}$`) })
const tell = (page: Page) => page.getByRole('button', { name: 'Báo studio là tôi đã chọn xong' })
const sheet = (page: Page) => page.getByRole('dialog', { name: 'Báo studio là bạn đã chọn xong' })
const message = (page: Page) => sheet(page).getByRole('textbox')
const noteField = (page: Page) => page.getByLabel('Bạn muốn chỉnh gì?')
const viewer = (page: Page) => page.getByRole('dialog', { name: /^IMG_/ })

async function openPicks(page: Page) {
  await open(page)
  await dock(page).getByRole('button', { name: 'Xem lại' }).click()
  await expect(rows(page).first()).toBeVisible()
}

async function bigEnough(page: Page, locator: ReturnType<typeof remove>) {
  const box = (await locator.boundingBox())!
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
}

test('Review opens the picks with their notes, and Back returns to the same place on the wall', async ({ page }) => {
  const server = await mockAlbum(page, { total: 40, chosen: [1, 3], notes: { 3: 'Làm sáng khuôn mặt' } })
  await open(page)
  await expect(dock(page)).toContainText('2/8 ảnh đã chọn')
  await page.evaluate(() => window.scrollTo(0, 900))
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(900)
  await dock(page).getByRole('button', { name: 'Xem lại' }).click()
  await expect(picks(page).getByRole('heading', { level: 1, name: 'Ảnh bạn chọn' })).toBeFocused()
  await expect(picks(page).getByText('2/8 ảnh đã chọn')).toBeVisible()
  await expect(rows(page)).toHaveCount(2)
  await expect(row(page, 3)).toContainText('Làm sáng khuôn mặt')
  await expect(editNote(page, 3)).toHaveText('Sửa ghi chú')
  await expect(editNote(page, 1)).toHaveText('Thêm ghi chú')
  for (const target of [remove(page, 1), editNote(page, 1), tell(page)]) await bigEnough(page, target)
  await page.goBack()
  await expect(picks(page)).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(900)
  await expect(dock(page).getByRole('button', { name: 'Xem lại' })).toBeFocused()
  expect(server.pages.filter(entry => entry.startsWith('all:'))).toEqual(['all:0'])
  expect(page.url()).toContain(`/album/${albumId}`)
})

test('the tab, the back button and Escape open and leave the same screen', async ({ page }) => {
  await mockAlbum(page, { chosen: [0] })
  await open(page)
  const tab = page.getByRole('button', { name: 'Ảnh bạn chọn 1' })
  await tab.click()
  await expect(rows(page)).toHaveCount(1)
  await picks(page).getByRole('button', { name: 'Tất cả ảnh' }).click()
  await expect(picks(page)).toHaveCount(0)
  await expect(tab).toBeFocused()
  await tab.press('Enter')
  await expect(rows(page)).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(picks(page)).toHaveCount(0)
  expect(await page.evaluate(() => !!history.state?.zenoPicks)).toBe(false)
})

test('removing keeps an Undo, moves focus to the next photo, and Undo brings the note back', async ({ page }) => {
  const server = await mockAlbum(page, { chosen: [1, 3, 5], notes: { 3: 'Làm sáng' } })
  await openPicks(page)
  await remove(page, 3).press('Enter')
  await expect(row(page, 3)).toContainText('Đã bỏ ảnh')
  await expect(thumb(page, 5)).toBeFocused()
  await expect(picks(page).getByText('2/8 ảnh đã chọn')).toBeVisible()
  await expect(picks(page).getByRole('status').filter({ hasText: `Đã bỏ ${name(3)}` })).toHaveCount(1)
  await expect.poll(() => server.selected.has(id(3))).toBe(false)
  await bigEnough(page, undo(page, 3))
  await page.waitForTimeout(6200)
  await undo(page, 3).press('Enter')
  await expect(row(page, 3)).toContainText('Làm sáng')
  await expect(thumb(page, 3)).toBeFocused()
  await expect.poll(() => server.selected.has(id(3))).toBe(true)
  await expect(picks(page).getByText('3/8 ảnh đã chọn')).toBeVisible()
  // The last row has no next one: the previous photo takes focus.
  await remove(page, 5).click()
  await expect(thumb(page, 3)).toBeFocused()
})

test('Undo right after a slow removal ends chosen, without the row flickering away again', async ({ page }) => {
  const server = await mockAlbum(page, { chosen: [1, 3], notes: { 1: 'Giữ lại' } })
  await openPicks(page)
  const release = server.holdSaves()
  await remove(page, 1).click()
  await undo(page, 1).click()
  await expect(remove(page, 1)).toBeVisible()
  await page.evaluate(() => {
    const seen = window as unknown as { flickers: number }
    seen.flickers = 0
    new MutationObserver(() => { if (document.body.innerText.includes('Đã bỏ ảnh')) seen.flickers++ }).observe(document.body, { subtree: true, childList: true, characterData: true })
  })
  release()
  await expect.poll(() => server.writes.length).toBe(2)
  await expect.poll(() => server.selected.has(id(1))).toBe(true)
  await page.waitForTimeout(200)
  await expect(row(page, 1)).toContainText('Giữ lại')
  expect(await page.evaluate(() => (window as unknown as { flickers: number }).flickers)).toBe(0)
})

test('a removal that fails puts the pick back and says so', async ({ page }) => {
  const server = await mockAlbum(page, { chosen: [1, 3] })
  await openPicks(page)
  server.faults.save = 1
  await remove(page, 1).click()
  await expect(picks(page).getByRole('status').filter({ hasText: /không|thử lại/i })).toHaveCount(1)
  await expect(remove(page, 1)).toBeVisible()
  await expect(picks(page).getByText('2/8 ảnh đã chọn')).toBeVisible()
  expect(server.selected.has(id(1))).toBe(true)
})

test('removing while the note is still saving, then Undo, keeps that note', async ({ page }) => {
  const server = await mockAlbum(page, { chosen: [1], notes: { 1: 'Cũ' } })
  await openPicks(page)
  await editNote(page, 1).click()
  await expect(noteField(page)).toHaveValue('Cũ')
  const release = server.holdNotes()
  await noteField(page).fill('Mới')
  await page.getByRole('button', { name: 'Đóng ghi chú' }).click()
  // The heart is pressed while that save is still on the way.
  await viewer(page).getByRole('button', { name: 'Đã chọn', exact: true }).click()
  expect(server.selected.has(id(1))).toBe(true)
  release()
  await expect.poll(() => server.selected.has(id(1))).toBe(false)
  await page.getByRole('button', { name: 'Đóng ảnh' }).click()
  await expect(row(page, 1)).toContainText('Đã bỏ ảnh')
  await undo(page, 1).click()
  await expect(row(page, 1)).toContainText('Mới')
  expect(server.bodies.get(id(1))!.body).toBe('Mới')
})

for (const known of [false, true]) {
  test(`Undo after another device filled the limit (${known ? 'already polled' : 'not yet polled'}) stays removed and says why`, async ({ page }) => {
    const server = await mockAlbum(page, { max: 2, chosen: [1, 3] })
    await openPicks(page)
    await remove(page, 1).click()
    await expect.poll(() => server.selected.has(id(1))).toBe(false)
    server.elsewhere([5])
    if (known) await expect(row(page, 5)).toBeVisible({ timeout: 10_000 })
    await undo(page, 1).click()
    await expect(picks(page).getByRole('status').filter({ hasText: 'Đã chọn đủ 2 ảnh.' })).toHaveCount(1)
    await expect(row(page, 1)).toContainText('Đã bỏ ảnh')
    await expect(undo(page, 1)).toBeVisible()
    await expect(row(page, 5)).toBeVisible()
    expect([...server.selected].sort()).toEqual([id(3), id(5)])
  })
}

test('the studio finalizing with the picks open leaves no edit control and shows the final set', async ({ page }) => {
  const server = await mockAlbum(page, { chosen: [1, 3], notes: { 3: 'Làm sáng' } })
  await openPicks(page)
  server.finalize()
  await expect(page.getByRole('heading', { level: 1, name: '2 ảnh đã chốt của bạn' })).toBeVisible({ timeout: 10_000 })
  await expect(picks(page)).toHaveCount(0)
  await expect(page.getByRole('status').filter({ hasText: 'Studio đã chốt bộ ảnh.' })).toHaveCount(1)
  await expect(page.getByRole('button', { name: /^(Bỏ ảnh|Sửa ghi chú|Thêm ghi chú|Báo studio)/ })).toHaveCount(0)
  expect(server.bodies.get(id(3))!.body).toBe('Làm sáng')
})

test('the studio finalizing with the finish sheet open keeps the message and takes the sending away', async ({ page }) => {
  const server = await mockAlbum(page, { chosen: [1, 3] })
  await openPicks(page)
  await tell(page).click()
  await message(page).fill('Mình chọn xong rồi, cảm ơn nhé')
  server.finalize()
  await expect(sheet(page).getByText('Studio đã chốt bộ ảnh.', { exact: false })).toBeVisible({ timeout: 10_000 })
  await expect(message(page)).toHaveValue('Mình chọn xong rồi, cảm ơn nhé')
  await expect(sheet(page).getByRole('button', { name: 'Chia sẻ lời nhắn' })).toHaveCount(0)
  await expect(sheet(page).getByRole('button', { name: 'Sao chép lời nhắn' })).toBeVisible()
  await sheet(page).getByRole('button', { name: 'Đóng' }).click()
  await expect(page.getByRole('heading', { level: 1, name: '2 ảnh đã chốt của bạn' })).toBeVisible()
  await expect(picks(page)).toHaveCount(0)
})

test('the studio finalizing while a note is typed from the picks keeps the text on screen', async ({ page }) => {
  const server = await mockAlbum(page, { chosen: [1] })
  await openPicks(page)
  await editNote(page, 1).click()
  await expect(noteField(page)).toHaveValue('')
  server.finalize()
  await noteField(page).fill('Chưa kịp lưu')
  await expect(page.getByText('Ghi chú này chưa được lưu vì', { exact: false })).toBeVisible()
  await expect(noteField(page)).toHaveValue('Chưa kịp lưu')
})

test('Edit note opens the note sheet; Back closes the sheet, then the photo, then the picks', async ({ page }) => {
  const server = await mockAlbum(page, { chosen: [1], notes: { 1: 'Cũ' } })
  await openPicks(page)
  await editNote(page, 1).click()
  await expect(page.getByRole('heading', { name: 'Bạn muốn chỉnh gì?' })).toBeFocused()
  await expect(page.locator('textarea')).toHaveCount(1)
  await noteField(page).fill('Mới')
  await page.goBack()
  await expect(page.getByRole('button', { name: 'Đóng ghi chú' })).toHaveCount(0)
  await expect(viewer(page)).toBeVisible()
  await page.goBack()
  await expect(viewer(page)).toHaveCount(0)
  await expect(row(page, 1)).toContainText('Mới')
  await expect(editNote(page, 1)).toBeFocused()
  expect(server.bodies.get(id(1))!.body).toBe('Mới')
  await page.goBack()
  await expect(picks(page)).toHaveCount(0)
})

test('notes that cannot be read get a retry line while the photos still work', async ({ page }) => {
  const server = await mockAlbum(page, { chosen: [1, 3], notes: { 1: 'Làm sáng' } })
  server.faults.notes = 2
  await openPicks(page)
  await expect(picks(page).getByText('Chưa tải được ghi chú của bạn.').first()).toBeVisible()
  await thumb(page, 1).click()
  await expect(viewer(page)).toBeVisible()
  await page.getByRole('button', { name: 'Đóng ảnh' }).click()
  await remove(page, 3).click()
  await expect.poll(() => server.selected.has(id(3))).toBe(false)
  server.faults.notes = 0
  await picks(page).getByRole('button', { name: 'Thử lại' }).click()
  await expect(row(page, 1)).toContainText('Làm sáng')
  await expect(picks(page).getByRole('button', { name: 'Thử lại' })).toHaveCount(0)
})

test('the picks load page by page while the list scrolls', async ({ page }) => {
  const server = await mockAlbum(page, { total: 200, max: null, chosen: Array.from({ length: 180 }, (_, index) => index) })
  await openPicks(page)
  await expect.poll(() => server.pages.filter(entry => entry.startsWith('selected:'))).toEqual(['selected:0'])
  await rows(page).nth(47).scrollIntoViewIfNeeded()
  await expect.poll(() => rows(page).count()).toBeGreaterThan(48)
  await rows(page).last().scrollIntoViewIfNeeded()
  await expect.poll(() => rows(page).count()).toBe(180)
})

/** Replaces the system share sheet and the clipboard, and records what each was given. */
async function stubSharing(page: Page, share: 'ok' | 'cancel' | 'missing') {
  await page.addInitScript(mode => {
    const seen = window as unknown as { shared: unknown[]; copied: string[] }
    seen.shared = []
    seen.copied = []
    Object.defineProperty(navigator, 'share', { configurable: true, value: mode === 'missing' ? undefined : async (data: unknown) => {
      seen.shared.push(data)
      if (mode === 'cancel') throw new DOMException('cancelled', 'AbortError')
    } })
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text: string) => { seen.copied.push(text) } } })
  }, share)
}
const given = (page: Page) => page.evaluate(() => {
  const seen = window as unknown as { shared: { text: string }[]; copied: string[] }
  return { shared: seen.shared, copied: seen.copied }
})

test('telling the studio shares only an editable message, and sends nothing to the server', async ({ page }) => {
  await stubSharing(page, 'ok')
  const server = await mockAlbum(page, { chosen: [1, 3], notes: { 3: 'Riêng tư' } })
  await openPicks(page)
  await tell(page).click()
  const written = 'Mình đã chọn xong 2 ảnh trong album “Mai & Quang”.'
  await expect(message(page)).toHaveValue(written)
  await expect(sheet(page)).toContainText('Bạn vẫn đổi được ảnh cho tới khi studio chốt.')
  await sheet(page).getByRole('button', { name: 'Chia sẻ lời nhắn' }).click()
  await message(page).fill(`${written} Cảm ơn!`)
  await sheet(page).getByRole('button', { name: 'Chia sẻ lời nhắn' }).click()
  const { shared, copied } = await given(page)
  expect(shared).toEqual([{ text: written }, { text: `${written} Cảm ơn!` }])
  expect(copied).toEqual([])
  expect(JSON.stringify(shared)).not.toMatch(/token|secret|http|IMG_|Riêng tư/)
  expect(server.writes).toEqual([])
})

test('the finish sheet waits for the picks to be saved before it lets the count be sent', async ({ page }) => {
  await stubSharing(page, 'ok')
  const server = await mockAlbum(page, { chosen: [1, 3] })
  await openPicks(page)
  const release = server.holdSaves()
  await remove(page, 1).click()
  await tell(page).click()
  const send = sheet(page).getByRole('button', { name: 'Chia sẻ lời nhắn' })
  const copy = sheet(page).getByRole('button', { name: 'Sao chép lời nhắn' })
  await expect(sheet(page).getByText('Đang lưu ảnh bạn chọn…')).toBeVisible()
  await expect(send).toBeDisabled()
  await expect(copy).toBeDisabled()
  release()
  await expect(send).toBeEnabled()
  await expect(copy).toBeEnabled()
  await expect(sheet(page).getByText('Đang lưu ảnh bạn chọn…')).toHaveCount(0)
  await expect(sheet(page).getByRole('alert')).toHaveCount(0)
  await expect(message(page)).toHaveValue(/ 1 ảnh /)
  expect(server.selected.size).toBe(1)
})

test('a save that fails under the finish sheet is said there, with the count the server has', async ({ page }) => {
  await stubSharing(page, 'ok')
  const server = await mockAlbum(page, { chosen: [1, 3] })
  await openPicks(page)
  server.faults.save = 1
  const release = server.holdSaves()
  await remove(page, 1).click()
  await tell(page).click()
  await expect(sheet(page).getByRole('button', { name: 'Chia sẻ lời nhắn' })).toBeDisabled()
  release()
  await expect(sheet(page).getByRole('alert')).toHaveText(/\S/)
  await expect(message(page)).toHaveValue(/ 2 ảnh /)
  await expect(sheet(page).getByRole('button', { name: 'Chia sẻ lời nhắn' })).toBeEnabled()
  // Longer than the toast lasts: the sheet keeps saying it.
  await page.waitForTimeout(4500)
  await expect(sheet(page).getByRole('alert')).toBeVisible()
})

test('without a share sheet the message is copied', async ({ page }) => {
  await stubSharing(page, 'missing')
  await mockAlbum(page, { chosen: [1] })
  await openPicks(page)
  await tell(page).click()
  await expect(sheet(page).getByRole('button', { name: 'Chia sẻ lời nhắn' })).toHaveCount(0)
  await sheet(page).getByRole('button', { name: 'Sao chép lời nhắn' }).click()
  await expect(sheet(page).getByRole('status')).toHaveText('Đã sao chép lời nhắn.')
  expect((await given(page)).copied).toEqual(['Mình đã chọn xong 1 ảnh trong album “Mai & Quang”.'])
})

test('closing the share sheet is not an error', async ({ page }) => {
  await stubSharing(page, 'cancel')
  await mockAlbum(page, { chosen: [1] })
  await openPicks(page)
  await tell(page).click()
  await sheet(page).getByRole('button', { name: 'Chia sẻ lời nhắn' }).click()
  await expect.poll(async () => (await given(page)).shared.length).toBe(1)
  await expect(sheet(page).getByRole('alert')).toHaveCount(0)
  await expect(sheet(page).getByRole('status')).toHaveText('')
  expect((await given(page)).copied).toEqual([])
  await page.keyboard.press('Escape')
  await expect(sheet(page)).toHaveCount(0)
  await expect(tell(page)).toBeFocused()
  await expect(picks(page)).toBeVisible()
})

for (const { kind, min, max, line } of [
  { kind: 'exact', min: null, max: 3, line: 'Studio cần đúng 3 ảnh.' },
  { kind: 'minimum', min: 3, max: null, line: 'Studio cần ít nhất 3 ảnh.' },
  { kind: 'range', min: 3, max: 5, line: 'Studio cần ít nhất 3 ảnh.' },
]) {
  test(`an unmet ${kind} limit is stated on the finish sheet without blocking it`, async ({ page }) => {
    await stubSharing(page, 'ok')
    const server = await mockAlbum(page, { kind, min, max, chosen: [1, 3] })
    await openPicks(page)
    await tell(page).click()
    await expect(sheet(page)).toContainText(line)
    await sheet(page).getByRole('button', { name: 'Chia sẻ lời nhắn' }).click()
    await expect.poll(async () => (await given(page)).shared.length).toBe(1)
    await page.keyboard.press('Escape')
    server.elsewhere([5])
    await expect(picks(page).getByText(/3.*ảnh đã chọn/)).toBeVisible({ timeout: 10_000 })
    await tell(page).click()
    await expect(sheet(page)).not.toContainText(line)
  })
}

test('with nothing left chosen there is nothing to tell', async ({ page }) => {
  await mockAlbum(page, { chosen: [1] })
  await openPicks(page)
  await remove(page, 1).click()
  await expect(undo(page, 1)).toBeFocused()
  await expect(tell(page)).toHaveCount(0)
  await picks(page).getByRole('button', { name: 'Tất cả ảnh' }).click()
  await page.getByRole('button', { name: 'Ảnh bạn chọn 0' }).click()
  await expect(picks(page).getByText('Chưa có ảnh được chọn.')).toBeVisible()
})

for (const viewport of [{ width: 320, height: 568 }, { width: 844, height: 390 }]) {
  test(`the finish button never covers the last pick at ${viewport.width}×${viewport.height} with large text`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await mockAlbum(page, { chosen: [0, 1, 2, 3, 4], notes: { 4: 'Làm mịn da và xoá người phía sau giúp mình nhé' } })
    await openPicks(page)
    await page.evaluate(() => { document.documentElement.style.fontSize = '24px' })
    await remove(page, 4).scrollIntoViewIfNeeded()
    const last = (await remove(page, 4).boundingBox())!
    expect(last.y + last.height).toBeLessThanOrEqual((await tell(page).boundingBox())!.y)
    await expect(tell(page)).toBeInViewport({ ratio: 1 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width)
    await remove(page, 4).click()
    await expect(undo(page, 4)).toBeVisible()
  })
}
