import { expect, test } from '@playwright/test'

const studioId = '11111111-1111-4111-8111-111111111111'
const draftId = '33333333-3333-4333-8333-333333333333'
const publishedId = '22222222-2222-4222-8222-222222222222'
const expiresAt = '2099-01-01T00:00:00.000Z'

test('studio owner sorts, edits, archives, restores, and deletes drafts from the list', async ({ page }) => {
  let albums = [
    { id: publishedId, title: 'Zebra', status: 'PUBLISHED', photoCount: 2, selectedCount: 0, selectionLimit: 3, latestVersionNumber: null, expiresAt, archivedAt: null },
    { id: draftId, title: 'An', status: 'DRAFT', photoCount: 2, selectedCount: 0, selectionLimit: 3, latestVersionNumber: null, expiresAt, archivedAt: null },
  ]
  await page.route('**/api/auth/get-session', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ user: { id: 'studio-user', name: 'Studio Mẫu', email: 'studio@example.com', emailVerified: true }, session: { id: 'session', userId: 'studio-user' } }) }))
  await page.route('**/api/studio', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ studios: [{ id: studioId, name: 'Studio Mẫu', role: 'owner' }] }) }))
  await page.route(`**/api/studio/${studioId}/albums`, route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ albums }) }))
  await page.route(`**/api/studio/${studioId}/albums/${draftId}`, route => {
    if (route.request().method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ settings: { limitKind: 'maximum', limitMin: null, limitMax: 3, durationDays: 15 } }) })
    if (route.request().method() === 'PATCH') {
      const body = route.request().postDataJSON() as { title: string }
      albums = albums.map(item => item.id === draftId ? { ...item, title: body.title } : item)
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' })
    }
    albums = albums.filter(item => item.id !== draftId)
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' })
  })
  await page.route(`**/api/studio/${studioId}/albums/${publishedId}/archive`, route => {
    albums = albums.map(item => item.id === publishedId ? { ...item, archivedAt: new Date().toISOString() } : item)
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' })
  })
  await page.route(`**/api/studio/${studioId}/albums/${publishedId}/restore`, route => {
    albums = albums.map(item => item.id === publishedId ? { ...item, archivedAt: null } : item)
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' })
  })

  await page.goto('/studio?view=all')
  await expect(page.getByRole('table')).toBeVisible()
  const sort = page.getByRole('combobox', { name: 'Sắp xếp album' })
  await sort.focus()
  await sort.press('ArrowDown')
  await expect(sort).toHaveAttribute('aria-expanded', 'true')
  await sort.press('Enter')
  await expect(sort).toHaveAttribute('aria-expanded', 'false')
  await expect(page.locator('tbody tr th').first()).toContainText('An')
  await page.getByRole('button', { name: 'Tùy chọn An' }).click()
  await page.getByRole('button', { name: 'Sửa album' }).click()
  const editPanel = page.getByRole('dialog')
  await expect(editPanel).toBeVisible()
  await expect(editPanel).toHaveCSS('animation-duration', '0.18s')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(editPanel).toHaveCSS('animation-name', 'none')
  await page.getByRole('dialog').getByLabel('Tên album').fill('Album mới')
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click()
  await expect(page.getByRole('row').filter({ hasText: 'Album mới' })).toBeVisible()

  await page.getByRole('button', { name: 'Tùy chọn Zebra' }).click()
  await page.route(`**/api/studio/${studioId}/albums/${publishedId}`, async route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: {
      expiresAt, selectedCount: 2, settings: { limitKind: 'maximum', limitMax: 3, limitMin: null, durationDays: 15 },
    } })
    expect(route.request().postDataJSON()).toEqual({ title: 'Zebra', expiresOn: '2099-02-01', limit: { kind: 'maximum', count: 2 } })
    return route.fulfill({ json: { ok: true } })
  })
  await page.getByRole('button', { name: 'Sửa album' }).click()
  const publishedDialog = page.getByRole('dialog')
  const date = publishedDialog.getByRole('button', { name: /Ngày hết hạn/ })
  await date.click()
  await page.keyboard.press('Escape')
  await expect(date).toBeFocused()
  await date.click()
  await publishedDialog.getByRole('button', { name: 'Tháng sau' }).click()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Enter')
  await expect(date).toHaveAttribute('aria-expanded', 'false')
  await expect(publishedDialog.getByRole('spinbutton')).toHaveCSS('appearance', 'textfield')
  await publishedDialog.getByRole('spinbutton').fill('1')
  await expect(publishedDialog.getByRole('button', { name: 'Lưu thay đổi' })).toBeDisabled()
  await publishedDialog.getByRole('spinbutton').fill('2')
  await publishedDialog.getByRole('button', { name: 'Lưu thay đổi' }).click()
  await expect(publishedDialog).toBeHidden()
  await page.getByRole('button', { name: 'Tùy chọn Zebra' }).click()
  await page.getByRole('button', { name: 'Lưu trữ', exact: true }).click()
  await expect(page.getByRole('row').filter({ hasText: 'Zebra' })).toHaveCount(0)
  await page.getByRole('button', { name: /Đã lưu trữ/ }).click()
  await expect(page.getByRole('row').filter({ hasText: 'Zebra' })).toBeVisible()
  await page.getByRole('button', { name: 'Tùy chọn Zebra' }).click()
  await page.getByRole('button', { name: 'Khôi phục' }).click()
  await expect(page.getByRole('row').filter({ hasText: 'Zebra' })).toHaveCount(0)
  await page.getByRole('button', { name: /Đang quản lý/ }).click()
  await page.getByRole('button', { name: 'Tùy chọn Album mới' }).click()
  await page.getByRole('button', { name: 'Xóa bản nháp' }).click()
  await expect(page.getByRole('dialog')).toContainText('không thể hoàn tác')
  await page.getByRole('dialog').getByRole('button', { name: 'Xóa bản nháp' }).click()
  await expect(page.getByRole('row').filter({ hasText: 'Album mới' })).toHaveCount(0)
})

test('studio album list uses cards on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.route('**/api/auth/get-session', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ user: { id: 'studio-user', name: 'Studio Mẫu', email: 'studio@example.com', emailVerified: true }, session: { id: 'session', userId: 'studio-user' } }) }))
  await page.route('**/api/studio', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ studios: [{ id: studioId, name: 'Studio Mẫu', role: 'owner' }] }) }))
  await page.route(`**/api/studio/${studioId}/albums`, route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ albums: [{ id: draftId, title: 'Album mobile', status: 'DRAFT', photoCount: 2, selectedCount: 0, selectionLimit: 3, latestVersionNumber: null, expiresAt, archivedAt: null }] }) }))
  await page.goto('/studio?view=all')
  await expect(page.getByRole('article').filter({ hasText: 'Album mobile' })).toBeVisible()
  await expect(page.getByRole('table', { includeHidden: true })).toBeHidden()
})

test('studio owner deletes an expired album from the list and from its page', async ({ page }) => {
  const expiredId = '55555555-5555-4555-8555-555555555555'
  const pastExpiry = '2020-01-01T00:00:00.000Z'
  let albums = [
    { id: publishedId, title: 'Hết hạn một', status: 'EXPIRED', photoCount: 2, selectedCount: 1, selectionLimit: 3, latestVersionNumber: 1, expiresAt: pastExpiry, archivedAt: null },
    // Overdue but not yet flipped by the expiry job: still treated as expired.
    { id: expiredId, title: 'Hết hạn hai', status: 'PUBLISHED', photoCount: 2, selectedCount: 1, selectionLimit: 3, latestVersionNumber: null, expiresAt: pastExpiry, archivedAt: null },
  ]
  const deleted: string[] = []
  await page.route('**/api/auth/get-session', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ user: { id: 'studio-user', name: 'Studio Mẫu', email: 'studio@example.com', emailVerified: true }, session: { id: 'session', userId: 'studio-user' } }) }))
  await page.route('**/api/studio', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ studios: [{ id: studioId, name: 'Studio Mẫu', role: 'owner' }] }) }))
  await page.route(`**/api/studio/${studioId}/albums`, route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ albums }) }))
  for (const id of [publishedId, expiredId]) {
    await page.route(`**/api/studio/${studioId}/albums/${id}`, route => {
      if (route.request().method() === 'DELETE') {
        deleted.push(id)
        albums = albums.filter(item => item.id !== id)
        return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' })
      }
      const album = albums.find(item => item.id === id)!
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        id, title: album.title, status: album.status, expiresAt: album.expiresAt, archivedAt: null, canFinalize: false, canEditDownloadSettings: false,
        hasResults: true, previousCount: 1, settings: { limitKind: 'maximum', limitMin: null, limitMax: 3 }, photoCount: 2, selectedCount: 1,
      }) })
    })
    await page.route(`**/api/studio/${studioId}/albums/${id}/photos?*`, route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [], nextCursor: null, total: 2, selectedCount: 1 }) }))
  }

  await page.goto('/studio?view=all')
  await page.getByRole('button', { name: 'Tùy chọn Hết hạn một' }).click()
  await expect(page.getByRole('button', { name: 'Sửa album' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Xóa album', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Xóa album đã hết hạn?' })
  await expect(dialog).toContainText('Ảnh gốc trên Google Drive không bị xóa')
  await dialog.getByRole('button', { name: 'Xóa album' }).click()
  await expect(page.getByRole('row').filter({ hasText: 'Hết hạn một' })).toHaveCount(0)

  await page.getByRole('link', { name: 'Hết hạn hai' }).click()
  await expect(page.getByText('link khách đã bị khóa')).toBeVisible()
  await page.getByRole('button', { name: 'Xóa album ngay' }).click()
  await page.getByRole('dialog', { name: 'Xóa album đã hết hạn?' }).getByRole('button', { name: 'Xóa album' }).click()
  // Deleting from the album page goes back to the list it was opened from.
  await expect(page).toHaveURL(new RegExp(`/studio\\?view=all&studio=${studioId}$`))
  expect(deleted).toEqual([publishedId, expiredId])
})

test('edits from the album page on mobile after a customer selects another photo', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const workspace = {
    id: publishedId, title: 'Album mobile', status: 'PUBLISHED', currentCycle: 1, expiresAt, photoCount: 5, selectedCount: 1,
    settings: { limitKind: 'maximum', limitMin: null, limitMax: 4, durationDays: 15 }, hasResults: false, previousCount: 0,
  }
  await page.route('**/api/auth/get-session', route => route.fulfill({ json: { user: { id: 'owner', name: 'Owner', email: 'owner@example.com', emailVerified: true }, session: { id: 'session', userId: 'owner' } } }))
  await page.route('**/api/studio', route => route.fulfill({ json: { studios: [{ id: studioId, name: 'Studio', role: 'owner' }] } }))
  const root = `**/api/studio/${studioId}/albums/${publishedId}`
  await page.route(root + '/photos?*', route => route.fulfill({ json: { items: [], nextCursor: null, total: 5, selectedCount: 1 } }))
  await page.route(root, route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: workspace })
    const input = route.request().postDataJSON()
    if (input.limit.count === 1) return route.fulfill({ status: 409, json: { data: { code: 'album.limitBelowSelected', selectedCount: 2 } } })
    expect(input).toEqual({ title: workspace.title, limit: { kind: 'maximum', count: 2 } })
    workspace.settings.limitMax = 2
    return route.fulfill({ json: { ok: true } })
  })
  await page.goto(`/studio/albums/${publishedId}?studio=${studioId}`)
  await page.getByRole('button', { name: 'Thao tác khác' }).click()
  await page.getByRole('button', { name: 'Sửa album' }).click()
  const dialog = page.getByRole('dialog')
  const dateButton = dialog.getByRole('button', { name: /Ngày hết hạn/ })
  await expect(dateButton).toBeVisible()
  const panelHeight = await dialog.evaluate(element => element.clientHeight)
  await dateButton.click()
  const calendar = dialog.getByRole('group', { name: /Ngày hết hạn/ })
  await expect(calendar).toBeVisible()
  expect(await dialog.evaluate(element => element.clientHeight)).toBe(panelHeight)
  const bounds = await calendar.boundingBox()
  expect(bounds!.x).toBeGreaterThanOrEqual(0)
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(390)
  await calendar.getByRole('button', { pressed: true }).click()
  await expect(dateButton).toHaveAttribute('aria-expanded', 'false')
  const save = dialog.getByRole('button', { name: 'Lưu thay đổi' })
  await dialog.getByRole('spinbutton').fill('1')
  await save.click()
  await expect(dialog.getByText('Khách đã chọn 2 ảnh')).toBeVisible()
  await expect(save).toBeDisabled()
  await dialog.getByRole('spinbutton').fill('2')
  await save.click()
  await expect(dialog).toBeHidden()
})
