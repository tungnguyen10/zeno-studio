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
async function mockAlbum(page: Page, selected: string[] = [photoA, photoB]) {
  const server = {
    status: 'PUBLISHED',
    cycle: 1,
    selected: new Set(selected),
    selectionVersion: 0,
    notes: { [photoA]: { body: '', version: 0 }, [photoB]: { body: '', version: 0 } } as Record<string, { body: string; version: number }>,
    noteReadFails: false,
    notePutStatus: 200,
    noteDelay: 0,
    selectDelay: 0,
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
    if (path.endsWith('/photos')) return json({ items: [photoA, photoB].map((id, index) => ({ id, sourceFileId: `drive-${index}`, filename: names[id], width: 800, height: 1000, status: 'READY', sortOrder: index, selected: server.selected.has(id) })), nextCursor: null, total: 2, selectedCount: server.selected.size })
    if (path.endsWith('/selection')) return json({ version: server.selectionVersion, selectedPhotoIds: [...server.selected] })
    const id = path.split('/').pop()!
    if (path.includes('/selection/')) {
      const wanted = (request.postDataJSON() as { selected: boolean }).selected
      server.log.push(`${wanted ? 'select' : 'unselect'} start`)
      await wait(server.selectDelay)
      if (wanted) server.selected.add(id)
      else server.selected.delete(id)
      server.log.push(`${wanted ? 'select' : 'unselect'} end`)
      return json({ status: 'saved', cycle: server.cycle, changed: true, version: ++server.selectionVersion, selected: wanted, count: server.selected.size })
    }
    if (path.includes('/notes/') && request.method() === 'GET') return server.noteReadFails ? json({ statusMessage: 'Read failed' }, 500) : json(server.notes[id])
    if (path.includes('/notes/')) {
      const body = request.postDataJSON() as NoteBody
      server.notePuts.push({ photoId: id, ...body })
      server.log.push('note start')
      await wait(server.noteDelay)
      const note = server.notes[id]!
      server.log.push('note end')
      if (server.notePutStatus !== 200) return json({ statusMessage: 'Note failed' }, server.notePutStatus)
      if (body.expectedCycle !== server.cycle) return json({ status: 'stale_cycle', cycle: server.cycle, changed: false, version: 0, body: '' })
      if (body.expectedVersion !== note.version) return json({ status: 'conflict', cycle: server.cycle, changed: false, ...note })
      server.notes[id] = { body: body.text, version: note.version + 1 }
      return json({ status: 'saved', cycle: server.cycle, changed: true, ...server.notes[id] })
    }
    return json({})
  })
  return server
}

const noteField = (page: Page) => page.getByLabel('Ghi chú chỉnh sửa')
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
  await page.getByRole('button', { name: 'Ghi chú: Ghi chú' }).click()
  await noteField(page).fill('Chỉnh sáng')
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

test('finalizing during typing keeps the draft readable and copyable', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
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
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('Chỉnh sáng')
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
  await page.getByRole('button', { name: 'Ghi chú: Ghi chú' }).click()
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
