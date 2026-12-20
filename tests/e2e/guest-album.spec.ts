import { expect, test } from '@playwright/test'

const albumId = '22222222-2222-4222-8222-222222222222'
const studioId = '11111111-1111-4111-8111-111111111111'
const adminToken = 'a'.repeat(43)
const customerToken = 'b'.repeat(43)

test('creates a published guest album and shows separate customer and admin links', async ({ page }) => {
  let submittedLimit: unknown
  await page.route('**/api/guest/albums', route => {
    submittedLimit = (route.request().postDataJSON() as { limit: unknown }).limit
    return route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify({ id: albumId, status: 'PUBLISHED', photoCount: 1, adminToken, customerToken }),
    })
  })
  await page.goto('/')
  await page.getByRole('link', { name: /Tạo album nhanh/ }).first().click()
  await expect(page.getByRole('button', { name: 'Tạo và xuất bản album' })).toBeEnabled()
  await page.getByLabel('Tên album').fill('Album khách')
  await page.getByLabel('Link folder Drive').fill('https://drive.google.com/drive/folders/folder123')
  await page.getByRole('checkbox', { name: 'Không giới hạn' }).uncheck()
  await page.getByLabel('Tối đa ảnh chọn').fill('12')
  await page.getByRole('button', { name: 'Tạo và xuất bản album' }).click()
  expect(submittedLimit).toEqual({ kind: 'maximum', count: 12 })
  await expect(page.getByRole('link', { name: /album\/.*token=/ })).toHaveAttribute('href', `http://127.0.0.1:43627/album/${albumId}?token=${customerToken}`)
  await expect(page.getByRole('link', { name: /guest\/albums\/.*admin-/ })).toHaveAttribute('href', `http://127.0.0.1:43627/guest/albums/${albumId}#admin-${adminToken}`)
  await expect(page.getByText('Hãy lưu lại; hiện chưa thể lấy lại nếu mất.')).toBeVisible()
})

test('exchanges a guest admin link, shares a new customer link, and claims into an owned studio', async ({ page }) => {
  let exchanged = 0
  await page.route(`**/api/guest/albums/${albumId}/access`, route => {
    exchanged++
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ albumId }) })
  })
  await page.route(`**/api/guest/albums/${albumId}`, route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ id: albumId, title: 'Guest album', status: 'PUBLISHED', expiresAt: '2026-10-30T00:00:00.000Z', canFinalize: true, hasResults: false, settings: { limitKind: 'unlimited', limitMin: null, limitMax: null }, photoCount: 0, selectedCount: 0 }),
  }))
  await page.route(/\/api\/(guest|studio\/[^/]+)\/albums\/[^/]+\/photos/, route => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify({ items: [], nextCursor: null, total: 0, selectedCount: 0 }),
  }))
  await page.route(`**/api/guest/albums/${albumId}/share`, route => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify({ customerToken }),
  }))
  await page.route('**/api/auth/get-session', route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ user: { id: 'owner', name: 'Owner', email: 'owner@example.com', emailVerified: true }, session: { id: 'session', userId: 'owner' } }),
  }))
  await page.route('**/api/studio', route => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify({ studios: [{ id: studioId, role: 'owner' }] }),
  }))
  await page.route(`**/api/guest/albums/${albumId}/claim`, route => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify({ albumId, studioId }),
  }))
  await page.route(`**/api/studio/${studioId}/albums/${albumId}`, route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ id: albumId, title: 'Guest album', status: 'PUBLISHED', expiresAt: '2026-10-30T00:00:00.000Z', canFinalize: true, hasResults: false, settings: { limitKind: 'unlimited', limitMin: null, limitMax: null }, photoCount: 0, selectedCount: 0 }),
  }))
  await page.goto(`/guest/albums/${albumId}#admin-${adminToken}`)
  await expect(page.getByRole('button', { name: 'Cấp link khách mới' })).toBeVisible()
  await expect(page).toHaveURL(`http://127.0.0.1:43627/guest/albums/${albumId}`)
  expect(exchanged).toBe(1)
  await page.getByRole('button', { name: 'Cấp link khách mới' }).click()
  await expect(page.getByRole('link', { name: /album\/.*token=/ })).toHaveAttribute('href', `http://127.0.0.1:43627/album/${albumId}?token=${customerToken}`)
  await page.getByRole('button', { name: 'Nhận album vào tài khoản' }).click()
  await expect(page).toHaveURL(`http://127.0.0.1:43627/studio/albums/${albumId}?studio=${studioId}`)
})

test('guest admin gets the same finalized result and reopen controls on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  let status = 'FINALIZED'
  await page.route(`**/api/guest/albums/${albumId}`, route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ id: albumId, title: 'Guest album', status, expiresAt: '2030-01-01T00:00:00Z', canFinalize: true, hasResults: true, previousCount: 1, settings: { limitKind: 'unlimited', limitMin: null, limitMax: null }, photoCount: 1, selectedCount: 1 }),
  }))
  await page.route(`**/api/guest/albums/${albumId}/photos?*`, route => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify({ items: [], nextCursor: null, total: 1, selectedCount: 1 }),
  }))
  await page.route(`**/api/guest/albums/${albumId}/reopen`, route => {
    status = 'PUBLISHED'
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ cycle: 2 }) })
  })
  await page.goto(`/guest/albums/${albumId}`)
  await expect(page.getByRole('link', { name: 'Xem kết quả' })).toBeVisible()
  await page.getByRole('button', { name: 'Thao tác khác' }).click()
  await page.getByRole('button', { name: 'Mở vòng chọn mới' }).click()
  await expect(page.getByRole('button', { name: 'Chốt 1 ảnh' })).toBeVisible()
})

test('exports guest results and opens Filter Files for the finalized version', async ({ page }) => {
  const versionId = '33333333-3333-4333-8333-333333333333'
  await page.route(`**/api/guest/albums/${albumId}/results?*`, route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ selectionVersionId: versionId, finalizedAt: '2026-10-17T00:00:00Z', versionNumber: 1, total: 1, notesCount: 1, nextCursor: null, items: [{ photoId: 'photo-1', filename: '01.jpg', notes: [{ text: 'Chỉnh sáng' }] }] }),
  }))
  await page.route(url => url.pathname === `/api/guest/albums/${albumId}/results/export` && url.searchParams.get('format') === 'selection-csv', route => route.fulfill({
    status: 200, headers: { 'content-type': 'text/csv', 'content-disposition': 'attachment; filename="selection.csv"' }, body: 'photo_id,filename\r\nphoto-1,01.jpg\r\n',
  }))
  await page.route(`**/api/guest/albums/${albumId}/selections/${versionId}/filter-manifest`, route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ albumId, selectionVersionId: versionId, versionNumber: 1, finalizedAt: '2026-10-17T00:00:00Z', items: [{ photoId: 'photo-1', originalFilename: '01.jpg', notes: [{ text: 'Chỉnh sáng' }] }] }),
  }))
  await page.goto(`/guest/albums/${albumId}/results`)
  await expect(page.getByRole('heading', { name: '01.jpg' })).toBeVisible()
  const download = page.waitForEvent('download')
  await page.getByText('Xuất danh sách / ghi chú').click()
  await page.getByRole('button', { name: 'Selection CSV' }).click()
  expect((await download).suggestedFilename()).toBe('selection.csv')
  await page.getByRole('link', { name: 'Lọc ảnh gốc' }).click()
  await expect(page).toHaveURL(`/guest/albums/${albumId}/filter?version=${versionId}`)
  await page.getByText('Xem tên file').click()
  await expect(page.getByText('01.jpg')).toBeVisible()
})
