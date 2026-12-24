import { expect, test, type Page } from '@playwright/test'

const albumId = '11111111-1111-4111-8111-111111111111'
const photoA = '22222222-2222-4222-8222-222222222222'
const photoB = '33333333-3333-4333-8333-333333333333'
const names: Record<string, string> = { [photoA]: 'A.jpg', [photoB]: 'B.jpg' }
const CONFLICT = 'Ghi chú này vừa được sửa ở thiết bị khác'
const STALE = 'Ghi chú này chưa được lưu vì album đã chốt, đã mở vòng chọn mới hoặc ảnh không còn được chọn.'
const SAVE_ERROR = 'Chưa lưu được ghi chú. Nội dung bạn gõ vẫn còn ở đây.'

type NoteBody = { text: string; expectedVersion: number; expectedCycle?: number }

/** A stateful album: two photos, a selection cycle and version-checked notes. Tests mutate it to act as the server. */
async function mockAlbum(page: Page, selected: string[] = [photoA, photoB], fillers = 0) {
  const ids = [photoA, photoB, ...Array.from({ length: fillers }, (_, index) => `44444444-4444-4444-8444-${String(index).padStart(12, '0')}`)]
  ids.slice(2).forEach((id, index) => { names[id] = `F${index}.jpg` })
  const emptyNotes = Object.fromEntries(ids.map(id => [id, { body: '', version: 0 }]))
  const server = {
    status: 'PUBLISHED',
    cycle: 1,
    selected: new Set(selected),
    selectionVersion: 0,
    notes: emptyNotes as Record<string, { body: string; version: number }>,
    noteReadFails: false,
    notePutStatus: 200,
    noteDelay: 0,
    /** Holds every note write until it resolves. */
    noteGate: Promise.resolve(),
    selectDelay: 0,
    selectStatus: 'saved',
    /** Holds every selection write until it resolves. */
    selectGate: Promise.resolve(),
    /** Holds every note read until it resolves. */
    noteReadGate: Promise.resolve(),
    /** Stores the note but answers 500, as when the reply is lost. */
    noteReplyLost: false,
    photoReads: 0,
    /** Writes in the order the server starts and finishes them. */
    log: [] as string[],
    notePuts: [] as (NoteBody & { photoId: string })[],
  }
  const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
  await page.addInitScript(() => localStorage.setItem('zeno-gallery-layout', 'grid'))
  await page.route('https://drive.google.com/thumbnail**', route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000"/>' }))
  await page.route(`**/api/album/${albumId}/**`, async route => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (path.endsWith('/access')) return json({ album: {
      id: albumId, title: 'Album ghi chú', status: server.status, currentCycle: server.cycle, expiresAt: '2030-01-01T00:00:00Z', joined: true, canJoin: false,
      settings: { limitKind: 'unlimited', limitMin: null, limitMax: null },
    } })
    if (path.endsWith('/photos')) server.photoReads++
    if (path.endsWith('/photos')) return json({ items: ids.map((id, index) => ({ id, sourceFileId: `drive-${index}`, filename: names[id], width: 800, height: 1000, status: 'READY', sortOrder: index, selected: server.selected.has(id) })), nextCursor: null, total: ids.length, selectedCount: server.selected.size })
    if (path.endsWith('/selection')) return json({ version: server.selectionVersion, selectedPhotoIds: [...server.selected] })
    if (path.endsWith('/notes')) return json({ notes: [] })
    const id = path.split('/').pop()!
    if (path.includes('/selection/')) {
      const wanted = (request.postDataJSON() as { selected: boolean }).selected
      server.log.push(`${wanted ? 'select' : 'unselect'} start`)
      await wait(server.selectDelay)
      await server.selectGate
      if (server.selectStatus !== 'saved') return json({ status: server.selectStatus, cycle: server.cycle, changed: false, version: server.selectionVersion, selected: !wanted, count: server.selected.size })
      if (wanted) server.selected.add(id)
      else server.selected.delete(id)
      server.log.push(`${wanted ? 'select' : 'unselect'} end`)
      return json({ status: 'saved', cycle: server.cycle, changed: true, version: ++server.selectionVersion, selected: wanted, count: server.selected.size })
    }
    if (path.includes('/notes/') && request.method() === 'GET') {
      await server.noteReadGate
      return server.noteReadFails ? json({ statusMessage: 'Read failed' }, 500) : json(server.notes[id])
    }
    if (path.includes('/notes/')) {
      const body = request.postDataJSON() as NoteBody
      server.notePuts.push({ photoId: id, ...body })
      server.log.push('note start')
      await wait(server.noteDelay)
      await server.noteGate
      const note = server.notes[id]!
      server.log.push('note end')
      if (server.notePutStatus !== 200) return json({ statusMessage: 'Note failed' }, server.notePutStatus)
      if (body.expectedCycle !== server.cycle) return json({ status: 'stale_cycle', cycle: server.cycle, changed: false, version: 0, body: '' })
      if (body.expectedVersion !== note.version) return json({ status: 'conflict', cycle: server.cycle, changed: false, ...note })
      server.notes[id] = { body: body.text, version: note.version + 1 }
      if (server.noteReplyLost) return json({ statusMessage: 'Lost' }, 500)
      return json({ status: 'saved', cycle: server.cycle, changed: true, ...server.notes[id] })
    }
    return json({})
  })
  return server
}

const noteField = (page: Page) => page.getByLabel('Bạn muốn chỉnh gì?')
const dialog = (page: Page, photoId: string) => page.getByRole('dialog', { name: names[photoId] })
const heart = (page: Page) => page.getByRole('complementary').getByRole('button', { name: /Đã chọn|Chọn ảnh/ })

async function openPhoto(page: Page, photoId = photoA) {
  await page.goto(`/album/${albumId}`)
  await page.getByRole('button', { name: `Mở ảnh ${names[photoId]}` }).click()
}

async function openNote(page: Page, photoId = photoA) {
  await openPhoto(page, photoId)
  await expect(noteField(page)).toBeEditable()
}

test('a conflict shows both notes and keeps the customer\'s text until they choose', async ({ page }) => {
  const server = await mockAlbum(page)
  await openNote(page)
  server.notes[photoA] = { body: 'Máy kia dòng 1\nMáy kia dòng 2', version: 3 }
  await noteField(page).fill('Bản tôi gõ')
  await expect(page.getByText(CONFLICT)).toBeVisible()
  await expect(noteField(page)).toHaveCount(0)
  await expect(page.getByRole('group', { name: 'Bản của bạn' })).toHaveText('Bản tôi gõ')
  await expect(page.getByRole('group', { name: 'Bản trên máy kia' })).toContainText('Máy kia dòng 2')
  await expect(page.getByText('Đã lưu ghi chú')).toHaveCount(0)
  await page.getByRole('button', { name: 'Đóng ảnh' }).click()
  await expect(dialog(page, photoA)).toBeVisible()
  expect(server.notePuts).toHaveLength(1)

  await page.getByRole('button', { name: 'Dùng bản của tôi' }).click()
  await expect(page.getByText('Đã lưu ghi chú')).toBeVisible()
  expect(server.notePuts.at(-1)).toMatchObject({ text: 'Bản tôi gõ', expectedVersion: 3 })
  await expect(noteField(page)).toHaveValue('Bản tôi gõ')

  server.notes[photoA] = { body: '', version: 9 }
  await noteField(page).fill('Sửa tiếp')
  await expect(page.getByRole('group', { name: 'Bản trên máy kia' })).toHaveText('(để trống)')
  await page.getByRole('button', { name: 'Dùng bản kia' }).click()
  await expect(noteField(page)).toHaveValue('')
  await page.waitForTimeout(1200)
  expect(server.notePuts).toHaveLength(3)
})

test('text typed while moving to the next photo is saved to the photo it was typed on', async ({ page }) => {
  const server = await mockAlbum(page)
  server.noteDelay = 500
  await openNote(page)
  await noteField(page).fill('Ghi chú A')
  await page.getByRole('button', { name: 'Ảnh tiếp theo' }).click()
  await noteField(page).fill('Ghi chú A thêm')
  await expect(dialog(page, photoB)).toBeVisible()
  await expect(noteField(page)).toHaveValue('')
  expect(server.notes[photoA]!.body).toBe('Ghi chú A thêm')
  expect(server.notePuts.map(put => put.photoId)).toEqual([photoA, photoA])
  expect(server.notePuts.every(put => put.expectedCycle === 1)).toBe(true)
})

test('a failed save keeps the photo open and Thử lại saves it', async ({ page }) => {
  const server = await mockAlbum(page)
  server.notePutStatus = 500
  await openNote(page)
  await noteField(page).fill('Chỉnh sáng')
  await page.getByRole('button', { name: 'Ảnh tiếp theo' }).click()
  await expect(page.getByRole('alert').filter({ hasText: SAVE_ERROR })).toBeVisible()
  await page.getByRole('button', { name: 'Đóng ảnh' }).click()
  await expect(dialog(page, photoA)).toBeVisible()
  await expect(noteField(page)).toHaveValue('Chỉnh sáng')
  await expect(page.getByText('Đã lưu ghi chú')).toHaveCount(0)

  server.notePutStatus = 200
  await page.getByRole('button', { name: 'Thử lại' }).click()
  await expect(page.getByText('Đã lưu ghi chú')).toBeVisible()
  expect(server.notes[photoA]!.body).toBe('Chỉnh sáng')
})

test('Bỏ thay đổi restores the saved note and lets the customer leave', async ({ page }) => {
  const server = await mockAlbum(page)
  server.notes[photoA] = { body: 'Đã có', version: 1 }
  server.notePutStatus = 500
  await openNote(page)
  await noteField(page).fill('Đã có thêm')
  await page.getByRole('button', { name: 'Bỏ thay đổi' }).click()
  await expect(noteField(page)).toHaveValue('Đã có')
  await page.getByRole('button', { name: 'Đóng ảnh' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('a note that cannot be loaded can be loaded again', async ({ page }) => {
  const server = await mockAlbum(page)
  server.notes[photoA] = { body: 'Đã có', version: 1 }
  server.noteReadFails = true
  await openPhoto(page)
  await expect(page.getByText('Không tải được ghi chú. Vui lòng thử lại.')).toBeVisible()
  await expect(noteField(page)).toHaveCount(0)
  server.noteReadFails = false
  await page.getByRole('button', { name: 'Thử tải lại ghi chú' }).click()
  await expect(noteField(page)).toHaveValue('Đã có')
})

test('unselecting right after typing saves the note before the unselect request', async ({ page }) => {
  const server = await mockAlbum(page)
  server.noteDelay = 500
  await openNote(page)
  await noteField(page).fill('Chỉnh sáng')
  await heart(page).click()
  await expect(heart(page)).toHaveAttribute('aria-pressed', 'false')
  await heart(page).click()
  await expect.poll(() => server.log).toContain('unselect end')
  expect(server.log).toEqual(['note start', 'note end', 'unselect start', 'unselect end'])
  expect(server.notes[photoA]!.body).toBe('Chỉnh sáng')
  await expect(heart(page)).toHaveAttribute('aria-pressed', 'false')
})

test('unselecting with a failing note save puts the heart back', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  const server = await mockAlbum(page)
  server.notePutStatus = 500
  server.noteDelay = 300
  await openPhoto(page)
  await page.getByRole('button', { name: 'Thêm ghi chú' }).click()
  await noteField(page).fill('Chỉnh sáng')
  // The sheet covers the heart on a phone.
  await page.getByRole('button', { name: 'Đóng ghi chú' }).click()
  await heart(page).click()
  await expect(heart(page)).toHaveAttribute('aria-pressed', 'false')
  await expect(page.getByText('Chưa bỏ chọn được vì ghi chú chưa lưu.')).toBeVisible()
  await expect(heart(page)).toHaveAttribute('aria-pressed', 'true')
  await expect(noteField(page)).toBeVisible()
  await expect(noteField(page)).toHaveValue('Chỉnh sáng')
  expect(server.log).not.toContain('unselect start')
})

test('a note typed right after selecting waits for the selection request', async ({ page }) => {
  const server = await mockAlbum(page, [])
  server.selectDelay = 1500
  await openPhoto(page)
  await heart(page).click()
  await noteField(page).fill('Chỉnh sáng')
  await expect(page.getByText('Đã lưu ghi chú')).toBeVisible()
  expect(server.log).toEqual(['select start', 'select end', 'note start', 'note end'])
  expect(server.notes[photoA]!.body).toBe('Chỉnh sáng')
})

test('finalizing during typing keeps the draft readable and copyable', async ({ page, context, browserName }) => {
  // Only Chromium can grant clipboard access, so only there can the copied text be read back.
  if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const server = await mockAlbum(page)
  await openNote(page)
  server.notePutStatus = 409
  server.status = 'FINALIZED'
  await noteField(page).fill('Chỉnh sáng')
  await expect(page.getByText(STALE)).toBeVisible()
  await expect(page.getByRole('dialog').getByRole('button', { name: /Đã chọn|Chọn ảnh/ })).toBeDisabled()
  await expect(noteField(page)).toHaveValue('Chỉnh sáng')
  await expect(noteField(page)).not.toBeEditable()

  await page.getByRole('button', { name: 'Sao chép' }).click()
  await expect(page.getByText('Đã sao chép ghi chú.')).toBeVisible()
  if (browserName === 'chromium') expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('Chỉnh sáng')
  await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('blocked')) })
  await page.getByRole('button', { name: 'Sao chép' }).click()
  await expect(page.getByText('Không sao chép được. Hãy giữ vào phần chữ đang được chọn để sao chép.')).toBeVisible()
  expect(await noteField(page).evaluate((field: HTMLTextAreaElement) => field.value.slice(field.selectionStart, field.selectionEnd))).toBe('Chỉnh sáng')

  await page.getByRole('button', { name: 'Đóng ảnh' }).click()
  await expect(dialog(page, photoA)).toBeVisible()
  await page.getByRole('button', { name: 'Bỏ bản nháp' }).click()
  await expect(page.getByRole('complementary')).toHaveCount(0)
  await page.getByRole('button', { name: 'Đóng ảnh' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('a draft from an old round is dropped and the note reopens in the new round', async ({ page }) => {
  const server = await mockAlbum(page)
  await openNote(page)
  server.cycle = 2
  server.notes[photoA] = { body: 'Vòng mới', version: 4 }
  await noteField(page).fill('Vòng cũ')
  await expect(page.getByText(STALE)).toBeVisible()
  await page.getByRole('button', { name: 'Bỏ bản nháp' }).click()
  await expect(noteField(page)).toHaveValue('Vòng mới')
  await noteField(page).fill('Vòng mới thêm')
  await expect(page.getByText('Đã lưu ghi chú')).toBeVisible()
  expect(server.notePuts.at(-1)).toMatchObject({ expectedCycle: 2, expectedVersion: 4 })
})

test('a long conflict fits a 360 px screen', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  const server = await mockAlbum(page)
  await openPhoto(page)
  await page.getByRole('button', { name: 'Thêm ghi chú' }).click()
  await expect(noteField(page)).toBeEditable()
  server.notes[photoA] = { body: 'b'.repeat(5000), version: 2 }
  await noteField(page).fill('dòng\n'.repeat(1000))
  await expect(page.getByText(CONFLICT)).toBeVisible()
  for (const name of ['Bản của bạn', 'Bản trên máy kia']) {
    const box = page.getByRole('group', { name })
    expect((await box.boundingBox())!.height).toBeLessThanOrEqual(128)
    expect(await box.evaluate(element => element.scrollHeight > element.clientHeight && element.scrollWidth <= element.clientWidth)).toBe(true)
  }
  for (const name of ['Dùng bản của tôi', 'Dùng bản kia']) {
    const button = page.getByRole('button', { name })
    await button.scrollIntoViewIfNeeded()
    await expect(button).toBeInViewport({ ratio: 1 })
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await button.click({ trial: true })
  }
  expect(await page.getByRole('complementary').evaluate(element => element.scrollWidth <= element.clientWidth && document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.getByRole('button', { name: 'Dùng bản kia' }).click()
  await expect(noteField(page)).toHaveValue('b'.repeat(5000))
})

const albumUrl = `/album/${albumId}?token=test-token`
const previousPage = '/tools/file-filter'
const onAlbum = (page: Page) => expect(page).toHaveURL(new RegExp(`/album/${albumId}\\?token=test-token$`))

/** A page to go back to, then the album with one photo open and its note ready. */
async function openFromPreviousPage(page: Page) {
  await page.goto(previousPage)
  await page.goto(albumUrl)
  await page.getByRole('button', { name: 'Mở ảnh A.jpg' }).click()
  await expect(noteField(page)).toBeEditable()
}

/** True when a reload or tab close would be held back by the browser's warning. */
const warnsOnUnload = (page: Page) => page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })))

/** Scrolls the 22-photo mobile gallery to its end, where the last tile is below the first screen. */
async function scrollToLastPhoto(page: Page) {
  const tile = page.getByRole('button', { name: 'Mở ảnh F19.jpg' })
  await expect(async () => {
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await expect(tile).toBeInViewport({ timeout: 500 })
  }).toPass()
  await tile.scrollIntoViewIfNeeded()
  const scrollY = await page.evaluate(() => window.scrollY)
  expect(scrollY).toBeGreaterThan(640)
  return { tile, scrollY }
}

test('Back closes the photo, keeps the album open, URL and scroll position', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await mockAlbum(page, [photoA, photoB], 20)
  await page.goto(albumUrl)
  await expect(page.getByRole('button', { name: 'Mở ảnh A.jpg' })).toBeVisible()
  // Switching apps makes Vue Router store this position on the album entry; it must not be restored later.
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  const { tile, scrollY } = await scrollToLastPhoto(page)
  // From the keyboard: Safari does not focus a clicked button, so only this leaves a focus to restore there.
  await tile.press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  expect(await page.evaluate(() => history.state)).toMatchObject({ zenoViewer: true, current: albumUrl })

  await page.goBack()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await onAlbum(page)
  await page.waitForTimeout(300)
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollY)
  await expect(tile).toBeFocused()
})

test('Back within 300 ms of typing saves the note', async ({ page }) => {
  const server = await mockAlbum(page)
  await openFromPreviousPage(page)
  await noteField(page).fill('Chỉnh sáng')
  await page.goBack()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await onAlbum(page)
  expect(server.notes[photoA]!.body).toBe('Chỉnh sáng')
  expect(server.notePuts).toHaveLength(1)
})

test('Back with a failing save keeps the photo and text, and works again after Thử lại', async ({ page }) => {
  const server = await mockAlbum(page)
  server.notePutStatus = 500
  await openFromPreviousPage(page)
  await noteField(page).fill('Chỉnh sáng')
  await page.goBack()
  await expect(page.getByRole('alert').filter({ hasText: SAVE_ERROR })).toBeVisible()
  await page.goBack()
  await expect(dialog(page, photoA)).toBeVisible()
  await expect(noteField(page)).toHaveValue('Chỉnh sáng')
  await onAlbum(page)

  server.notePutStatus = 200
  await page.getByRole('button', { name: 'Thử lại' }).click()
  await expect(page.getByText('Đã lưu ghi chú')).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await onAlbum(page)
})

test('one Back leaves the viewer after moving through several photos', async ({ page }) => {
  await mockAlbum(page)
  await openFromPreviousPage(page)
  const length = await page.evaluate(() => history.length)
  await page.getByRole('button', { name: 'Ảnh tiếp theo' }).click()
  await expect(dialog(page, photoB)).toBeVisible()
  await page.getByRole('button', { name: 'Ảnh trước' }).click()
  await expect(dialog(page, photoA)).toBeVisible()
  await page.getByRole('button', { name: 'Ảnh tiếp theo' }).click()
  await expect(dialog(page, photoB)).toBeVisible()
  expect(await page.evaluate(() => history.length)).toBe(length)
  await page.goBack()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await onAlbum(page)
})

test('closing with ✕ leaves no extra history entry', async ({ page }) => {
  await mockAlbum(page)
  await openFromPreviousPage(page)
  await page.getByRole('button', { name: 'Đóng ảnh' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('button', { name: 'Mở ảnh A.jpg' }).click()
  await page.getByRole('button', { name: 'Đóng ảnh' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await onAlbum(page)
  await page.goBack()
  await expect(page).toHaveURL(new RegExp(`${previousPage}$`))
})

for (const first of ['✕', 'Back']) test(`repeated Back, Escape and ✕ during a save close the photo once, ${first} first`, async ({ page }) => {
  await page.addInitScript(() => {
    const back = history.back.bind(history)
    const counted = window as unknown as { backCalls: number }
    counted.backCalls = 0
    history.back = () => { counted.backCalls++; back() }
  })
  const server = await mockAlbum(page)
  let releaseNote = () => {}
  server.noteGate = new Promise<void>(resolve => { releaseNote = resolve })
  await openFromPreviousPage(page)
  await noteField(page).fill('Chỉnh sáng')
  const close = page.getByRole('button', { name: 'Đóng ảnh' })
  const buttonAndKey = async () => {
    await close.click()
    await close.click()
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
  }
  const backs = async () => {
    // Spaced like quick human presses: the browser must register the re-added entry before it can go back from it.
    for (let press = 0; press < 3; press++) {
      await page.goBack()
      await page.waitForTimeout(100)
    }
  }
  for (const act of first === 'Back' ? [backs, buttonAndKey] : [buttonAndKey, backs]) await act()
  await expect(dialog(page, photoA)).toBeVisible()
  await onAlbum(page)
  releaseNote()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.waitForTimeout(500)
  await onAlbum(page)
  expect(await page.evaluate(() => (window as unknown as { backCalls: number }).backCalls)).toBe(1)
  expect(server.notePuts).toHaveLength(1)
  await page.goBack()
  await expect(page).toHaveURL(new RegExp(`${previousPage}$`))
})

test('Back still closes a photo opened after a reload of the viewer', async ({ page }) => {
  await mockAlbum(page)
  await openFromPreviousPage(page)
  await page.reload()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('button', { name: 'Mở ảnh A.jpg' }).click()
  await expect(dialog(page, photoA)).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await onAlbum(page)
})

test('closing a photo opened after a reload of the viewer keeps the scroll position', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await mockAlbum(page, [photoA, photoB], 20)
  await openFromPreviousPage(page)
  await page.reload()
  await expect(page.getByRole('button', { name: 'Mở ảnh A.jpg' })).toBeVisible()
  const { tile, scrollY } = await scrollToLastPhoto(page)
  await tile.click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.getByRole('button', { name: 'Đóng ảnh' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.waitForTimeout(300)
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollY)
})

for (const exit of ['visibilitychange', 'pagehide']) {
  test(`${exit} sends the unsaved note without waiting for autosave`, async ({ page }) => {
    const server = await mockAlbum(page)
    await openNote(page)
    await noteField(page).fill('Chỉnh sáng')
    await page.evaluate(type => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
      ;(type === 'pagehide' ? window : document).dispatchEvent(new Event(type))
    }, exit)
    await expect.poll(() => server.notePuts.length, { timeout: 500, intervals: [20] }).toBe(1)
  })
}

test('leaving the page sends the unsaved note', async ({ page }) => {
  // Chromium's Playwright routes never see a `keepalive` request made during unload, so record the call in the page.
  await page.addInitScript(() => {
    const send = window.fetch.bind(window)
    window.fetch = (input, init) => {
      if (init?.method === 'PUT' && String(input).includes('/notes/')) sessionStorage.setItem('test-note-put', JSON.stringify({ keepalive: init.keepalive, body: JSON.parse(String(init.body)) }))
      return send(input, init)
    }
  })
  await mockAlbum(page)
  await openNote(page)
  const prompts: string[] = []
  page.on('dialog', prompt => { prompts.push(prompt.type()); void prompt.accept() })
  await noteField(page).fill('Chỉnh sáng')
  expect(await page.evaluate(() => sessionStorage.getItem('test-note-put'))).toBeNull()
  await page.goto(previousPage)
  expect(prompts).toEqual(['beforeunload'])
  expect(JSON.parse(await page.evaluate(() => sessionStorage.getItem('test-note-put') ?? 'null'))).toMatchObject({ keepalive: true, body: { text: 'Chỉnh sáng', expectedVersion: 0, expectedCycle: 1 } })
})

test('warns before unload only while text is unsaved', async ({ page }) => {
  const server = await mockAlbum(page)
  server.notePutStatus = 500
  await openNote(page)
  expect(await warnsOnUnload(page)).toBe(false)
  await noteField(page).fill('Chỉnh sáng')
  expect(await warnsOnUnload(page)).toBe(true)
  await expect(page.getByText(SAVE_ERROR)).toBeVisible()
  expect(await warnsOnUnload(page)).toBe(true)
  server.notePutStatus = 200
  await page.getByRole('button', { name: 'Thử lại' }).click()
  await expect(page.getByText('Đã lưu ghi chú')).toBeVisible()
  expect(await warnsOnUnload(page)).toBe(false)
})

test('going back past the album with an unsaved note asks first', async ({ page }) => {
  const server = await mockAlbum(page)
  server.notePutStatus = 500
  await page.goto(previousPage)
  await page.waitForFunction(() => (document.querySelector('#__nuxt') as any)?.__vue_app__ && !(window as any).useNuxtApp?.().isHydrating)
  await page.waitForLoadState('networkidle')
  await page.evaluate(url => (document.querySelector('#__nuxt') as any).__vue_app__.config.globalProperties.$router.push(url), albumUrl)
  await page.getByRole('button', { name: 'Mở ảnh A.jpg' }).click()
  await noteField(page).fill('Chỉnh sáng')
  await expect(page.getByText(SAVE_ERROR)).toBeVisible()

  const asked: string[] = []
  let leave = false
  page.on('dialog', prompt => { asked.push(prompt.message()); void (leave ? prompt.accept() : prompt.dismiss()) })
  await page.evaluate(() => history.go(-2))
  await expect.poll(() => asked).toEqual(['Ghi chú chưa được lưu. Rời trang và bỏ bản nháp?'])
  await onAlbum(page)
  await expect(noteField(page)).toHaveValue('Chỉnh sáng')
  // The viewer entry is back, so a single Back still stays on the photo.
  await expect.poll(() => page.evaluate(() => history.state.zenoViewer)).toBe(true)
  await page.goBack()
  await expect(dialog(page, photoA)).toBeVisible()
  await onAlbum(page)
  expect(asked).toHaveLength(1)

  leave = true
  await page.evaluate(() => history.go(-2))
  await expect(page).toHaveURL(new RegExp(`${previousPage}$`))
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('Escape during IME composition does not close the photo', async ({ page }) => {
  await mockAlbum(page)
  await openNote(page)
  await noteField(page).evaluate(field => field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true })))
  await page.waitForTimeout(300)
  await expect(dialog(page, photoA)).toBeVisible()
  await noteField(page).press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

/** Text an IME has put in the field but not committed: `input` arrives, `compositionend` does not. */
const compose = (page: Page, value: string) => noteField(page).evaluate((field: HTMLTextAreaElement, value) => {
  field.focus()
  field.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }))
  field.value = value
  field.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true, inputType: 'insertCompositionText' }))
}, value)

test('a word still being composed is saved to the photo it was typed on', async ({ page }) => {
  const server = await mockAlbum(page)
  await openNote(page)
  await noteField(page).fill('Chỉnh')
  await expect(page.getByText('Đã lưu ghi chú')).toBeVisible()
  await compose(page, 'Chỉnh sáng')
  await expect(page.getByText('Đã lưu ghi chú')).toHaveCount(0)
  expect(await warnsOnUnload(page)).toBe(true)
  await page.getByRole('button', { name: 'Ảnh tiếp theo' }).click()
  await expect(dialog(page, photoB)).toBeVisible()
  expect(server.notes[photoA]!.body).toBe('Chỉnh sáng')
  expect(server.notes[photoB]!.body).toBe('')
})

test('a suggestion tapped while a word is being composed keeps both', async ({ page }) => {
  const server = await mockAlbum(page)
  await openNote(page)
  await compose(page, 'Chỉnh sáng')
  // As an IME does: leaving the field commits the word.
  await noteField(page).evaluate(field => field.addEventListener('blur', () => field.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true })), { once: true }))
  // A tap on iOS does not move the focus by itself.
  await page.getByRole('button', { name: 'Cắt cận hơn' }).evaluate((button: HTMLElement) => button.click())
  await noteField(page).evaluate(field => field.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true })))
  await expect(noteField(page)).toHaveValue('Chỉnh sáng\nCắt cận hơn')
  await expect.poll(() => server.notes[photoA]!.body).toBe('Chỉnh sáng\nCắt cận hơn')
})

test('a conflict keeps the word still being composed', async ({ page }) => {
  const server = await mockAlbum(page)
  await openNote(page)
  server.notes[photoA] = { body: 'Máy kia', version: 3 }
  let release = () => {}
  server.noteGate = new Promise<void>(resolve => { release = resolve })
  await noteField(page).fill('Bản tôi')
  await expect.poll(() => server.notePuts.length).toBe(1)
  await compose(page, 'Bản tôi gõ')
  release()
  await expect(page.getByRole('group', { name: 'Bản của bạn' })).toHaveText('Bản tôi gõ')
})

test('after a lost reply, more typing saves without a conflict', async ({ page }) => {
  const server = await mockAlbum(page)
  server.noteReplyLost = true
  await openNote(page)
  await noteField(page).fill('Chỉnh sáng')
  await expect(page.getByText(SAVE_ERROR)).toBeVisible()
  server.noteReplyLost = false
  await noteField(page).fill('Chỉnh sáng thêm')
  await expect(page.getByText('Đã lưu ghi chú')).toBeVisible()
  await expect(page.getByText(CONFLICT)).toHaveCount(0)
  expect(server.notes[photoA]!.body).toBe('Chỉnh sáng thêm')
})

test('Back while a discarded note is being restored waits for it', async ({ page }) => {
  const server = await mockAlbum(page)
  server.notes[photoA] = { body: 'Đã có', version: 1 }
  server.noteReplyLost = true
  await openFromPreviousPage(page)
  await noteField(page).fill('Đã có thêm')
  await expect(page.getByText(SAVE_ERROR)).toBeVisible()
  server.noteReplyLost = false
  let release = () => {}
  server.noteReadGate = new Promise<void>(resolve => { release = resolve })
  await page.getByRole('button', { name: 'Bỏ thay đổi' }).click()
  await page.goBack()
  await page.waitForTimeout(300)
  await expect(dialog(page, photoA)).toBeVisible()
  release()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await onAlbum(page)
  expect(server.notes[photoA]!.body).toBe('Đã có')
})

test('a note write that never answers times out and can be abandoned', async ({ page }) => {
  await page.clock.install()
  await page.setViewportSize({ width: 360, height: 640 })
  const server = await mockAlbum(page)
  server.noteGate = new Promise<void>(() => {})
  await openPhoto(page)
  await page.getByRole('button', { name: 'Thêm ghi chú' }).click()
  await noteField(page).fill('Chỉnh sáng')
  await page.getByRole('button', { name: 'Đóng ghi chú' }).click()
  await expect(noteField(page)).toBeHidden()
  await page.getByRole('button', { name: 'Đóng ảnh' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Đang lưu ghi chú…', visible: true })).toBeVisible()
  await page.clock.fastForward(15_000)
  await expect(page.getByText(SAVE_ERROR)).toBeVisible()
  await expect(dialog(page, photoA)).toBeVisible()

  server.noteReadFails = true
  await page.getByRole('button', { name: 'Bỏ thay đổi' }).click()
  await expect(page.getByText('Không tải được ghi chú. Vui lòng thử lại.')).toBeVisible()
  await page.getByRole('button', { name: 'Đóng ảnh' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('stepping while a save is pending says so without raising the closed note', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  const server = await mockAlbum(page)
  server.noteGate = new Promise<void>(() => {})
  await openPhoto(page)
  await page.getByRole('button', { name: 'Thêm ghi chú' }).click()
  await noteField(page).fill('Chỉnh sáng')
  await page.getByRole('button', { name: 'Đóng ghi chú' }).click()
  await page.getByRole('button', { name: 'Ảnh tiếp theo' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Đang lưu ghi chú…', visible: true })).toBeVisible()
  await expect(noteField(page)).toBeHidden()
  await expect(dialog(page, photoA)).toBeVisible()
})

test('a selection write that never answers does not hold the photo open', async ({ page }) => {
  await page.clock.install()
  const server = await mockAlbum(page, [])
  server.selectGate = new Promise<void>(() => {})
  await openPhoto(page)
  await heart(page).click()
  await noteField(page).fill('Chỉnh sáng')
  await page.getByRole('button', { name: 'Đóng ảnh' }).click()
  await expect.poll(() => server.log).toContain('select start')
  await page.clock.fastForward(15_000)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(server.notes[photoA]!.body).toBe('Chỉnh sáng')
})

test('a selection reload that never answers does not hold the photo open', async ({ page }) => {
  await page.clock.install()
  const server = await mockAlbum(page, [])
  server.selectStatus = 'conflict'
  let release = () => {}
  server.selectGate = new Promise<void>(resolve => { release = resolve })
  await openPhoto(page)
  await heart(page).click()
  await noteField(page).fill('Chỉnh sáng')
  await page.getByRole('button', { name: 'Đóng ảnh' }).click()
  await expect.poll(() => server.log).toContain('select start')
  let reloads = 0
  await page.route(`**/api/album/${albumId}/selection?**`, () => { reloads++ })
  await page.route(`**/api/album/${albumId}/selection`, () => { reloads++ })
  release()
  await expect.poll(() => reloads).toBe(1)
  expect(server.notePuts).toHaveLength(0)
  await page.clock.fastForward(15_000)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(server.notes[photoA]!.body).toBe('Chỉnh sáng')
})

test('a new round keeps the open viewer in place and reloads the photos after it closes', async ({ page }) => {
  const server = await mockAlbum(page)
  await openNote(page, photoB)
  const reads = server.photoReads
  server.cycle = 2
  await noteField(page).fill('Vòng cũ')
  await expect(page.getByText(STALE)).toBeVisible()
  await page.waitForTimeout(500)
  expect(server.photoReads).toBe(reads)
  await expect(page.getByRole('dialog').getByText('2 / 2')).toBeVisible()
  await page.getByRole('button', { name: 'Bỏ bản nháp' }).click()
  await expect(noteField(page)).toHaveValue('')
  await page.getByRole('button', { name: 'Đóng ảnh' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect.poll(() => server.photoReads).toBe(reads + 1)
})

test('focus follows the note into the conflict view and back', async ({ page }) => {
  const server = await mockAlbum(page)
  await openNote(page)
  server.notes[photoA] = { body: 'Máy kia', version: 3 }
  await noteField(page).fill('Bản tôi')
  await expect(page.getByText(CONFLICT)).toBeVisible()
  const view = page.locator('[tabindex="-1"]').filter({ hasText: CONFLICT })
  await expect(view).toBeFocused()
  await page.getByRole('button', { name: 'Dùng bản kia' }).click()
  await expect(noteField(page)).toBeFocused()

  server.notes[photoA] = { body: 'Máy kia sửa', version: 5 }
  let release = () => {}
  server.noteGate = new Promise<void>(resolve => { release = resolve })
  await noteField(page).fill('Bản tôi nữa')
  await expect.poll(() => server.notePuts.length).toBe(2)
  const close = page.getByRole('button', { name: 'Đóng ảnh' })
  await noteField(page).blur()
  release()
  await expect(page.getByText(CONFLICT)).toBeVisible()
  await expect(view).not.toBeFocused()
  await page.getByRole('button', { name: 'Dùng bản kia' }).click()
  await expect(noteField(page)).toBeVisible()
  await expect(noteField(page)).not.toBeFocused()
  await close.click()
})

test('a double tap on a photo whose unselect is held shows no heart', async ({ page }) => {
  const server = await mockAlbum(page)
  server.noteGate = new Promise<void>(() => {})
  await openNote(page)
  await noteField(page).fill('Chỉnh sáng')
  await heart(page).click()
  await expect(heart(page)).toHaveAttribute('aria-pressed', 'false')
  const pop = page.locator('.photo-placeholder > span')
  await page.getByRole('dialog').locator('.photo-placeholder').dblclick()
  expect(await pop.getAttribute('class')).toContain('opacity-0')
  await expect(heart(page)).toHaveAttribute('aria-pressed', 'false')
})

test('the note stays on screen while it is saved on a photo that lost its selection', async ({ page }) => {
  const server = await mockAlbum(page, [])
  server.selectStatus = 'limit_reached'
  server.selectDelay = 1500
  server.noteGate = new Promise<void>(() => {})
  await openPhoto(page)
  await heart(page).click()
  await noteField(page).fill('Chỉnh sáng')
  await expect.poll(() => server.log).toContain('note start')
  await expect(heart(page)).toHaveAttribute('aria-pressed', 'false')
  await expect(noteField(page)).toHaveValue('Chỉnh sáng')
})

test('the collapsed note flags text that is not saved', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  const server = await mockAlbum(page)
  server.notePutStatus = 500
  await openPhoto(page)
  await page.getByRole('button', { name: 'Thêm ghi chú' }).click()
  await noteField(page).fill('Chỉnh sáng')
  await expect(page.getByText(SAVE_ERROR)).toBeVisible()
  await page.getByRole('button', { name: 'Đóng ghi chú' }).click()
  await expect(page.getByRole('button', { name: /Ghi chú chưa được lưu/ })).toContainText('!')
})
