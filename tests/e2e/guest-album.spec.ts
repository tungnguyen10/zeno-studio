import { expect, test, type Locator, type Page } from '@playwright/test'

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
  await page.getByRole('link', { name: 'Tạo album', exact: true }).first().click()
  await expect(page.getByRole('button', { name: 'Tạo và xuất bản album' })).toBeEnabled()
  await expect(page.getByText('Tạo xong bạn nhận 2 link: link quản trị bí mật và link gửi khách. Hãy lưu link quản trị trước, vì mất là không lấy lại được.').filter({ visible: true })).toBeVisible()
  await page.getByLabel('Tên album').fill('Album khách')
  await page.getByLabel('Link folder Drive').fill('https://drive.google.com/drive/folders/folder123')
  await page.getByRole('checkbox', { name: 'Không giới hạn' }).uncheck()
  await page.getByLabel('Tối đa ảnh chọn').fill('12')
  await page.getByRole('button', { name: 'Tạo và xuất bản album' }).click()
  expect(submittedLimit).toEqual({ kind: 'maximum', count: 12 })
  await expect(page.getByRole('textbox', { name: 'Lời nhắn gửi khách' })).toHaveValue(new RegExp(`http://127\\.0\\.0\\.1:43627/album/${albumId}\\?token=${customerToken}$`))
  await expect(page.getByRole('link', { name: /guest\/albums\/.*admin-/ })).toHaveAttribute('href', `http://127.0.0.1:43627/guest/albums/${albumId}#admin-${adminToken}`)
  await expect(page.getByText('Cho đến khi bạn nhận album vào tài khoản, link này là cách chắc chắn duy nhất để quay lại. Nếu mất link, không ai lấy lại được, kể cả chúng tôi.')).toBeVisible()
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
  await expect(page.getByRole('textbox', { name: 'Lời nhắn gửi khách' })).toHaveValue(new RegExp(`http://127\\.0\\.0\\.1:43627/album/${albumId}\\?token=${customerToken}$`))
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

const customerHref = `http://127.0.0.1:43627/album/${albumId}?token=${customerToken}`
const adminHref = `http://127.0.0.1:43627/guest/albums/${albumId}#admin-${adminToken}`

async function createGuestAlbum(page: Page, title = 'Album khách', beforeSubmit?: () => Promise<void>) {
  await page.route('**/api/guest/albums', route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ id: albumId, status: 'PUBLISHED', photoCount: 1, adminToken, customerToken }),
  }))
  await page.goto('/create')
  await expect(page.getByRole('button', { name: 'Tạo và xuất bản album' })).toBeEnabled()
  await page.getByLabel('Tên album').fill(title)
  await page.getByLabel('Link folder Drive').fill('https://drive.google.com/drive/folders/folder123')
  await beforeSubmit?.()
  await page.getByRole('button', { name: 'Tạo và xuất bản album' }).click()
  const result = page.getByRole('region', { name: 'Link album vừa tạo' })
  await expect(result).toBeVisible()
  return result
}

// Headless browsers differ on clipboard permissions, so stand in for the clipboard itself.
async function setClipboard(page: Page, mode: 'allowed' | 'blocked') {
  await page.evaluate(mode => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: () => mode === 'allowed' ? Promise.resolve() : Promise.reject(new Error('blocked')),
    } })
  }, mode)
}

const pageWidth = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth)

const copyButtonNames = (scope: Locator) => scope.getByRole('button', { name: /^(Sao chép link quản trị|Chỉ sao chép link)$/ })
  .evaluateAll(buttons => buttons.map(button => button.getAttribute('aria-label') ?? button.textContent?.trim()))

// The innermost block that holds the given copy button and a status message.
const copyBlock = (scope: Locator, name: string) => scope.locator('div')
  .filter({ has: scope.page().getByRole('button', { name, exact: true }) })
  .filter({ has: scope.page().getByRole('status') })
  .last()

test('shows the management link before the customer link at 360 px', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  const result = await createGuestAlbum(page)
  await expect(result.getByRole('heading', { level: 2 })).toHaveText(['Giữ link này cho riêng bạn', 'Gửi cho khách'])
  const admin = await result.getByRole('button', { name: 'Sao chép link quản trị' }).boundingBox()
  const customer = await result.getByRole('button', { name: 'Chỉ sao chép link' }).boundingBox()
  expect(admin!.y).toBeLessThan(customer!.y)
  await page.setViewportSize({ width: 1440, height: 900 })
  expect(await copyButtonNames(result)).toEqual(['Sao chép link quản trị', 'Chỉ sao chép link'])
})

test('brings the management link into view after creating from a scrolled page', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  let scrolledBefore = 0
  const result = await createGuestAlbum(page, 'Album khách', async () => {
    await page.getByText('Hướng dẫn chia sẻ folder Drive').filter({ visible: true }).click()
    await page.getByRole('button', { name: 'Tạo và xuất bản album' }).scrollIntoViewIfNeeded()
    scrolledBefore = await page.evaluate(() => window.scrollY)
  })
  expect(scrolledBefore).toBeGreaterThan(300)
  await expect(result).toBeFocused()
  const header = (await page.getByRole('banner').boundingBox())!
  const heading = (await result.getByRole('heading', { name: 'Giữ link này cho riêng bạn' }).boundingBox())!
  expect(heading.y).toBeGreaterThanOrEqual(header.y + header.height)
  expect(heading.y + heading.height).toBeLessThanOrEqual(740)
})

test('shows a visible copy label on touch-sized buttons', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  const result = await createGuestAlbum(page)
  for (const name of ['Sao chép link quản trị', 'Chỉ sao chép link']) {
    const button = result.getByRole('button', { name, exact: true })
    await expect(button).toHaveText(name)
    const box = (await button.boundingBox())!
    expect(box.height).toBeGreaterThanOrEqual(44)
    expect(box.width).toBeGreaterThanOrEqual(44)
  }
  expect(await pageWidth(page)).toBeLessThanOrEqual(320)
})

test('only the link that is selected stays in the manual-copy state', async ({ page }) => {
  const result = await createGuestAlbum(page)
  await setClipboard(page, 'blocked')
  const admin = copyBlock(result, 'Sao chép link quản trị')
  const customer = copyBlock(result, 'Chỉ sao chép link')
  const blocked = 'Không sao chép được. Link đã được chọn sẵn, hãy sao chép thủ công.'
  await result.getByRole('button', { name: 'Chỉ sao chép link' }).click()
  await expect(customer.getByRole('status')).toHaveText(blocked)
  await result.getByRole('button', { name: 'Sao chép link quản trị' }).click()
  await expect(admin.getByRole('status')).toHaveText(blocked)
  await expect(customer.getByRole('status')).toHaveText('')
  await expect(customer.getByRole('link')).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toBe(adminHref)
})

test('a blocked copy keeps the other link\'s copied message', async ({ page }) => {
  const result = await createGuestAlbum(page)
  await setClipboard(page, 'allowed')
  await result.getByRole('button', { name: 'Sao chép link quản trị' }).click()
  await setClipboard(page, 'blocked')
  await result.getByRole('button', { name: 'Chỉ sao chép link' }).click()
  await expect(copyBlock(result, 'Chỉ sao chép link').getByRole('status')).toContainText('Không sao chép được.')
  await expect(copyBlock(result, 'Sao chép link quản trị').getByRole('status')).toHaveText('Đã sao chép link quản trị. Hãy dán vào nơi bạn giữ riêng.')
})

test('each copy button reports its own result', async ({ page }) => {
  const result = await createGuestAlbum(page)
  await setClipboard(page, 'allowed')
  await result.getByRole('button', { name: 'Sao chép link quản trị' }).click()
  await result.getByRole('button', { name: 'Chỉ sao chép link' }).click()
  const admin = copyBlock(result, 'Sao chép link quản trị')
  const customer = copyBlock(result, 'Chỉ sao chép link')
  await expect(admin.getByRole('status')).toHaveText('Đã sao chép link quản trị. Hãy dán vào nơi bạn giữ riêng.')
  await expect(customer.getByRole('status')).toHaveText('Đã sao chép link khách.')
})

test('a blocked clipboard shows and selects the full link', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  const result = await createGuestAlbum(page, 'a'.repeat(150))
  // Truncated links must not widen the page either.
  expect(await pageWidth(page)).toBeLessThanOrEqual(320)
  await setClipboard(page, 'blocked')
  const blocked = 'Không sao chép được. Link đã được chọn sẵn, hãy sao chép thủ công.'
  for (const [name, href] of [['Sao chép link quản trị', adminHref], ['Chỉ sao chép link', customerHref]] as const) {
    const block = copyBlock(result, name)
    const link = block.getByRole('link')
    await result.getByRole('button', { name, exact: true }).click()
    await expect(block.getByRole('status')).toHaveText(blocked)
    await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toBe(href)
    // Fully shown: nothing is cut off horizontally.
    expect(await link.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
    // Trying again after losing the selection selects the link again.
    await page.evaluate(() => window.getSelection()?.removeAllRanges())
    await result.getByRole('button', { name, exact: true }).click()
    await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toBe(href)
  }
  expect(await pageWidth(page)).toBeLessThanOrEqual(320)
  await setClipboard(page, 'allowed')
  await result.getByRole('button', { name: 'Sao chép link quản trị' }).click()
  const admin = copyBlock(result, 'Sao chép link quản trị')
  await expect(admin.getByRole('status')).toHaveText('Đã sao chép link quản trị. Hãy dán vào nơi bạn giữ riêng.')
  expect(await admin.getByRole('link').evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true)
  expect(await pageWidth(page)).toBeLessThanOrEqual(320)
})

async function openGuestAdmin(page: Page) {
  await page.route(`**/api/guest/albums/${albumId}/access`, route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ albumId }) }))
  await page.route(`**/api/guest/albums/${albumId}`, route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ id: albumId, title: 'Guest album', status: 'PUBLISHED', expiresAt: '2030-01-01T00:00:00Z', canFinalize: true, hasResults: false, settings: { limitKind: 'unlimited', limitMin: null, limitMax: null }, photoCount: 0, selectedCount: 0 }),
  }))
  await page.route(`**/api/guest/albums/${albumId}/photos?*`, route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [], nextCursor: null, total: 0, selectedCount: 0 }) }))
  await page.route(`**/api/guest/albums/${albumId}/share`, route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ customerToken }) }))
  await page.goto(`/guest/albums/${albumId}#admin-${adminToken}`)
}

test('the guest admin page selects the management link when the clipboard is blocked', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await openGuestAdmin(page)
  const body = page.locator('body')
  await expect(page.getByRole('button', { name: 'Sao chép link quản trị' })).toHaveText('Sao chép link quản trị')
  await setClipboard(page, 'blocked')
  await page.getByRole('button', { name: 'Sao chép link quản trị' }).click()
  const admin = copyBlock(body, 'Sao chép link quản trị')
  await expect(admin.getByRole('status')).toHaveText('Không sao chép được. Link đã được chọn sẵn, hãy sao chép thủ công.')
  await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toBe(adminHref)
  expect(await admin.getByRole('link').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
  expect(await pageWidth(page)).toBeLessThanOrEqual(320)
})

test('the guest admin page shows the management link first', async ({ page }) => {
  await openGuestAdmin(page)
  await page.getByRole('button', { name: 'Cấp link khách mới' }).click()
  await expect(page.getByRole('button', { name: 'Chỉ sao chép link' })).toBeVisible()
  const body = page.locator('body')
  expect(await copyButtonNames(body)).toEqual(['Sao chép link quản trị', 'Chỉ sao chép link'])
  await setClipboard(page, 'allowed')
  await page.getByRole('button', { name: 'Sao chép link quản trị' }).click()
  await page.getByRole('button', { name: 'Chỉ sao chép link' }).click()
  await expect(copyBlock(body, 'Sao chép link quản trị').getByRole('status')).toHaveText('Đã sao chép link quản trị. Hãy dán vào nơi bạn giữ riêng.')
  await expect(copyBlock(body, 'Chỉ sao chép link').getByRole('status')).toHaveText('Đã sao chép link khách.')
  await page.setViewportSize({ width: 320, height: 640 })
  await expect.poll(() => pageWidth(page)).toBeLessThanOrEqual(320)
})

const linkField = (page: Page) => page.getByRole('textbox', { name: 'Link folder Drive', exact: true })
const folderLink = 'https://drive.google.com/drive/folders/folder123'
const sharingSteps = [
  'Mở folder trong Google Drive rồi chọn Chia sẻ.',
  'Ở mục “Quyền truy cập chung”, chọn “Bất kỳ ai có đường liên kết”.',
  'Quay lại đây và thử lại.',
]

async function failCreation(page: Page, code?: string) {
  await page.route('**/api/guest/albums', route => route.fulfill({ status: 422, json: { statusCode: 422, ...(code ? { data: { code } } : {}) } }))
  await page.goto('/create')
  const submit = page.getByRole('button', { name: 'Tạo và xuất bản album' })
  await expect(submit).toBeEnabled()
  await page.getByLabel('Tên album').fill('Album khách')
  await linkField(page).fill(folderLink)
  await page.getByRole('checkbox', { name: 'Không giới hạn' }).uncheck()
  await page.getByLabel('Tối đa ảnh chọn').fill('12')
  await submit.click()
}

for (const [code, reason, withSteps] of [
  ['drive.noAccess', 'Không đọc được thư mục Drive.', true],
  ['drive.empty', 'Thư mục Drive không có ảnh có thể sử dụng.', true],
  ['drive.linkInvalid', 'Link thư mục Google Drive không hợp lệ.', false],
  ['drive.tooManyPhotos', 'Album vượt giới hạn 10.000 ảnh.', false],
] as const) {
  test(`${code} is explained under the link field and keeps the form`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await failCreation(page, code)
    const alert = page.getByRole('alert')
    await expect(alert).toHaveCount(1)
    await expect(alert).toContainText(reason)
    await expect(alert.getByRole('listitem')).toHaveText(withSteps ? sharingSteps : [])
    const field = linkField(page)
    await expect(field).toBeFocused()
    await expect(field).toHaveAttribute('aria-invalid', 'true')
    await expect(field).toHaveAttribute('aria-describedby', (await alert.getAttribute('id'))!)
    await expect(field).toBeInViewport({ ratio: 1 })
    const fieldBox = (await field.boundingBox())!
    const alertBox = (await alert.boundingBox())!
    const nextBox = (await page.getByLabel('Tối đa ảnh chọn').boundingBox())!
    expect(alertBox.y).toBeGreaterThan(fieldBox.y + fieldBox.height - 1)
    expect(alertBox.y + alertBox.height).toBeLessThan(nextBox.y)
    await expect(page.getByLabel('Tên album')).toHaveValue('Album khách')
    await expect(field).toHaveValue(folderLink)
    await expect(page.getByLabel('Tối đa ảnh chọn')).toHaveValue('12')
    await expect(page.getByRole('checkbox', { name: 'Không giới hạn' })).not.toBeChecked()
    await expect(page.getByRole('button', { name: 'Thử lại' })).toBeEnabled()
  })
}

for (const code of ['drive.busy', 'album.createLimited', undefined]) {
  test(`${code ?? 'an unknown failure'} stays above the submit button`, async ({ page }) => {
    await failCreation(page, code)
    const alert = page.getByRole('alert')
    await expect(alert).toHaveCount(1)
    const field = linkField(page)
    await expect(field).not.toHaveAttribute('aria-invalid')
    await expect(field).not.toHaveAttribute('aria-describedby')
    const submit = page.getByRole('button', { name: 'Tạo và xuất bản album' })
    const alertBox = (await alert.boundingBox())!
    expect(alertBox.y).toBeGreaterThan((await page.getByLabel('Tối đa ảnh chọn').boundingBox())!.y)
    expect(alertBox.y).toBeLessThan((await submit.boundingBox())!.y)
  })
}

for (const way of ['pasted', 'typed'] as const) {
  test(`a ${way} folder link without a scheme gets https:// and Enter submits it`, async ({ page }) => {
    const sent: unknown[] = []
    await page.route('**/api/guest/albums', route => {
      sent.push((route.request().postDataJSON() as { folderUrl: unknown }).folderUrl)
      return route.fulfill({ json: { id: albumId, status: 'PUBLISHED', photoCount: 1, adminToken, customerToken } })
    })
    await page.goto('/create')
    await expect(page.getByRole('button', { name: 'Tạo và xuất bản album' })).toBeEnabled()
    await page.getByLabel('Tên album').fill('Album khách')
    const link = 'drive.google.com/drive/u/1/folders/folder123'
    // `fill` enters the text in one input event, as a paste does.
    await (way === 'pasted' ? linkField(page).fill(link) : linkField(page).pressSequentially(link))
    await expect(linkField(page)).toHaveValue(`https://${link}`)
    await linkField(page).press('Enter')
    await expect(page.getByRole('region', { name: 'Link album vừa tạo' })).toBeVisible()
    expect(sent).toEqual([`https://${link}`])
  })
}

test('the folder error carries a decorative warning icon', async ({ page }) => {
  await failCreation(page, 'drive.linkInvalid')
  await expect(page.getByRole('alert').locator('svg[aria-hidden="true"]')).toBeVisible()
})

test('Enter that confirms composed text does not submit the form', async ({ page }) => {
  let requests = 0
  await page.route('**/api/guest/albums', route => {
    requests++
    return route.fulfill({ json: { id: albumId, status: 'PUBLISHED', photoCount: 1, adminToken, customerToken } })
  })
  await page.goto('/create')
  await expect(page.getByRole('button', { name: 'Tạo và xuất bản album' })).toBeEnabled()
  const title = page.getByLabel('Tên album')
  await title.fill('結婚式')
  await linkField(page).fill(folderLink)
  // A synthetic event never submits by itself, so what matters is whether the default was cancelled.
  const allowed = await title.evaluate(input => [{ isComposing: true }, { keyCode: 229 }, {}].map(init =>
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...init }))))
  expect(allowed).toEqual([false, false, true])
  expect(requests).toBe(0)
  await title.press('Enter')
  await expect(page.getByRole('region', { name: 'Link album vừa tạo' })).toBeVisible()
  expect(requests).toBe(1)
})

test.describe('a Drive link pasted on the homepage', () => {
  const SECRET = 'folderSecret123'
  const field = (page: Page) => page.getByRole('textbox', { name: 'Link thư mục Google Drive' })
  const submit = (page: Page) => page.getByRole('button', { name: 'Tạo album', exact: true })

  test('reaches the create form through memory only', async ({ page }) => {
    const link = `https://drive.google.com/drive/folders/${SECRET}`
    const seen: string[] = []
    page.on('request', request => seen.push(`${request.url()} ${JSON.stringify(request.headers())} ${request.postData() ?? ''}`))
    page.on('framenavigated', frame => seen.push(frame.url()))
    let body = ''
    await page.route('**/api/guest/albums', route => {
      body = route.request().postData()!
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: albumId, status: 'PUBLISHED', photoCount: 1, adminToken, customerToken }) })
    })
    await page.goto('/')
    await expect(submit(page)).toBeEnabled()
    await field(page).fill(link)
    await submit(page).click()
    await expect(page).toHaveURL('http://127.0.0.1:43627/create')
    await expect(page.getByLabel('Link folder Drive')).toHaveValue(link)
    const stored = await page.evaluate(() => JSON.stringify([
      { ...localStorage }, { ...sessionStorage }, document.cookie, history.state, location.href, (window as unknown as { dataLayer?: unknown[] }).dataLayer?.map(entry => Array.from(entry as ArrayLike<unknown>)) ?? null,
    ]))
    expect(stored).not.toContain(SECRET)
    expect(seen.join('\n')).not.toContain(SECRET)
    await page.getByLabel('Tên album').fill('Album khách')
    await page.getByRole('button', { name: 'Tạo và xuất bản album' }).click()
    await expect.poll(() => body).toContain(SECRET)
  })

  test('is handed over once', async ({ page }) => {
    await page.goto('/')
    await expect(submit(page)).toBeEnabled()
    await field(page).fill(`drive.google.com/drive/u/1/folders/${SECRET}`)
    await field(page).press('Enter')
    await expect(page.getByLabel('Link folder Drive')).toHaveValue(`https://drive.google.com/drive/u/1/folders/${SECRET}`)
    await page.getByRole('banner').getByRole('link', { name: 'Zeno Studio – Trang chủ' }).click()
    await expect(field(page)).toHaveValue('')
    await page.getByRole('contentinfo').getByRole('link', { name: 'Tạo album', exact: true }).click()
    await expect(page.getByLabel('Link folder Drive')).toHaveValue('')
  })

  test('is explained under the field when it is empty or not a Drive folder', async ({ page }) => {
    await page.goto('/')
    await expect(submit(page)).toBeEnabled()
    const reason = page.getByRole('alert').filter({ hasText: 'Dán link thư mục Google Drive, dạng drive.google.com/drive/folders/…' })
    for (const value of ['', 'https://example.com/drive/folders/abc123', 'https://drive.google.com/file/d/abc123/view']) {
      await field(page).fill(value)
      await submit(page).click()
      await expect(reason).toBeVisible()
      await expect(field(page)).toHaveAttribute('aria-invalid', 'true')
      await expect(field(page)).toHaveAccessibleDescription(/Dán link thư mục/)
      await expect(field(page)).toBeFocused()
      expect((await reason.boundingBox())!.y).toBeGreaterThan((await field(page).boundingBox())!.y)
      await expect(page).toHaveURL('http://127.0.0.1:43627/')
      await field(page).fill('d')
      await expect(reason).toHaveCount(0)
    }
  })

  test('never reaches the address bar when the page is not interactive yet', async ({ page }) => {
    let release!: () => void
    const held = new Promise<void>(resolve => { release = resolve })
    await page.route('**/*', async (route) => {
      if (route.request().resourceType() === 'script') await held
      await route.continue()
    })
    const visited: string[] = []
    page.on('framenavigated', frame => visited.push(frame.url()))
    await page.goto('/', { waitUntil: 'commit' })
    const link = `https://drive.google.com/drive/folders/${SECRET}`
    await field(page).fill(link)
    await field(page).press('Enter')
    await submit(page).click({ force: true })
    // Long enough for a native submit to have navigated.
    await page.waitForTimeout(500)
    expect(visited).toEqual(['http://127.0.0.1:43627/'])
    release()
    await expect(submit(page)).toBeEnabled()
    // What was typed while waiting is kept.
    await expect(field(page)).toHaveValue(link)
    await submit(page).click()
    await expect(page.getByLabel('Link folder Drive')).toHaveValue(link)
  })
})
