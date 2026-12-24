import { expect, test, type Locator, type Page } from '@playwright/test'

const albumId = '11111111-1111-4111-8111-111111111111'
const token = 'a'.repeat(43)

const album = {
  id: albumId, title: 'Album mẫu', status: 'PUBLISHED', currentCycle: 1, expiresAt: '2030-01-01T00:00:00Z',
  joined: true, canJoin: false, settings: { limitKind: 'unlimited', limitMin: null, limitMax: null },
}

async function mockAlbum(page: Page, hasCookie: () => boolean, onRedeem: () => void, redeemOk = true) {
  await page.route(`**/api/album/${albumId}/**`, route => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    const json = (status: number, body: unknown) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (path.endsWith('/access') && request.method() === 'POST') {
      onRedeem()
      return redeemOk ? json(200, { scope: 'customer', participantId: null }) : json(403, { statusMessage: 'denied', data: { code: 'link.invalid' } })
    }
    if (path.endsWith('/access')) return hasCookie() ? json(200, { album }) : json(403, { statusMessage: 'denied' })
    if (path.endsWith('/photos')) return json(200, { items: [], nextCursor: null, total: 0, selectedCount: 0 })
    if (path.endsWith('/selection')) return json(200, { version: 0, selectedPhotoIds: [] })
    return route.continue()
  })
}

test('keeps the token in the URL and redeems it once when no cookie exists', async ({ page }) => {
  let cookie = false
  let redeemed = 0
  await mockAlbum(page, () => cookie, () => { redeemed++; cookie = true })

  await page.goto(`/album/${albumId}?token=${token}`)
  await expect(page.getByRole('heading', { name: 'Album mẫu' })).toBeVisible()
  await expect(page).toHaveURL(`/album/${albumId}?token=${token}`)

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Album mẫu' })).toBeVisible()
  expect(redeemed).toBe(1)
})

test('explains a link that has lost its token', async ({ page }) => {
  await mockAlbum(page, () => false, () => {})
  await page.goto(`/album/${albumId}`)
  await expect(page.getByText('Link thiếu mã truy cập')).toBeVisible()
})

test('rejects a token that cannot be redeemed', async ({ page }) => {
  await mockAlbum(page, () => false, () => {}, false)
  await page.goto(`/album/${albumId}?token=${token}`)
  await expect(page.getByText('Link album không hợp lệ, đã hết hạn hoặc không nhận thêm người. Hãy xin studio link mới.', { exact: true })).toBeVisible()
})

const adminToken = 'b'.repeat(43)
const customerLink = `http://127.0.0.1:43627/album/${albumId}?token=${token}`
const adminLink = `http://127.0.0.1:43627/guest/albums/${albumId}#admin-${adminToken}`
const message = `Album "Mai & Quang" đã sẵn sàng. Mở link bằng Safari/Chrome (trong Zalo/Messenger: bấm ⋯ → Mở bằng trình duyệt) để chọn ảnh:\n\n${customerLink}`

type Share = 'completes' | 'cancelled' | 'refused' | 'missing'

// Headless browsers differ in sharing and clipboard support, so both are stood in for and recorded.
async function stubSharing(page: Page, share: Share, clipboard: 'allowed' | 'blocked') {
  await page.evaluate(([share, clipboard]) => {
    const log = { shared: [] as unknown[], copied: [] as string[] }
    Object.assign(window, { sharing: log })
    Object.defineProperty(navigator, 'share', { configurable: true, value: share === 'missing' ? undefined : (data: unknown) => {
      log.shared.push(data)
      if (share === 'completes') return Promise.resolve()
      return Promise.reject(new DOMException('no', share === 'cancelled' ? 'AbortError' : 'NotAllowedError'))
    } })
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (text: string) => {
      if (clipboard === 'blocked') return Promise.reject(new Error('blocked'))
      log.copied.push(text)
      return Promise.resolve()
    } } })
  }, [share, clipboard] as const)
}

const sharingLog = (page: Page) => page.evaluate(() => (window as unknown as { sharing: { shared: unknown[]; copied: string[] } }).sharing)
const selectedText = (field: Locator) => field.evaluate((el: HTMLTextAreaElement) => el.value.slice(el.selectionStart, el.selectionEnd))

async function createAlbum(page: Page) {
  await page.route('**/api/guest/albums', route => route.fulfill({ json: { id: albumId, status: 'PUBLISHED', photoCount: 240, adminToken, customerToken: token } }))
  await page.goto('/create')
  const submit = page.getByRole('button', { name: 'Tạo và xuất bản album' })
  await expect(submit).toBeEnabled()
  await page.getByLabel('Tên album').fill('Mai & Quang')
  await page.getByLabel('Link folder Drive').fill('https://drive.google.com/drive/folders/folder123')
  await submit.click()
  const result = page.getByRole('region', { name: 'Link album vừa tạo' })
  await expect(result).toBeVisible()
  return {
    result,
    field: result.getByRole('textbox', { name: 'Lời nhắn gửi khách' }),
    share: result.getByRole('button', { name: 'Gửi cho khách', exact: true }),
    copyLink: result.getByRole('button', { name: 'Chỉ sao chép link', exact: true }),
  }
}

test('names the finished album and puts the private link before the client message', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2030-12-11T05:00:00Z'))
  const { result, field, share } = await createAlbum(page)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mai & Quang đã sẵn sàng')
  await expect(page.getByText('240 ảnh, mở đến 26 tháng 12')).toBeVisible()
  await expect(result.getByRole('heading', { level: 2 })).toHaveText(['Giữ link này cho riêng bạn', 'Gửi cho khách'])
  await expect(result).toContainText('Cho đến khi bạn nhận album vào tài khoản, link này là cách chắc chắn duy nhất để quay lại. Nếu mất link, không ai lấy lại được, kể cả chúng tôi.')
  await expect(result.getByRole('link', { name: adminLink })).toHaveAttribute('href', adminLink)
  await expect(field).toHaveValue(message)
  // The message holds a private token, so no spell checker or autofill may read it.
  await expect(field).toHaveAttribute('spellcheck', 'false')
  await expect(field).toHaveAttribute('autocomplete', 'off')
  // Side by side on a wide screen; stacked on a phone, the private link is above.
  await page.setViewportSize({ width: 390, height: 844 })
  const admin = (await result.getByRole('button', { name: 'Sao chép link quản trị' }).boundingBox())!
  expect(admin.y).toBeLessThan((await share.boundingBox())!.y)
  await expect(result.getByRole('link', { name: 'Mở album' })).toHaveAttribute('href', adminLink)
})

for (const width of [320, 390]) {
  test(`shows the whole message, link included, at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 })
    const { field } = await createAlbum(page)
    expect(await field.evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1)
  })
}

test('shares the message as shown through the system sheet, without the clipboard', async ({ page }) => {
  const { field, share } = await createAlbum(page)
  await stubSharing(page, 'completes', 'allowed')
  await field.fill(`Chào bạn!\n${customerLink}`)
  await share.click()
  expect(await sharingLog(page)).toEqual({ shared: [{ text: `Chào bạn!\n${customerLink}` }], copied: [] })
})

test('a cancelled share copies nothing and leaves the link on screen', async ({ page }) => {
  const { result, field, share } = await createAlbum(page)
  await stubSharing(page, 'cancelled', 'allowed')
  await share.click()
  await expect.poll(async () => (await sharingLog(page)).shared.length).toBe(1)
  expect((await sharingLog(page)).copied).toEqual([])
  await expect(field).toHaveValue(message)
  await expect(result.getByText(/Đã sao chép|Không sao chép được/)).toHaveCount(0)
})

for (const way of ['missing', 'refused'] as const) {
  test(`copies the message when system sharing is ${way}`, async ({ page }) => {
    const { result, share } = await createAlbum(page)
    await stubSharing(page, way, 'allowed')
    await share.click()
    await expect(result.getByText('Đã sao chép lời nhắn kèm link.')).toBeVisible()
    expect((await sharingLog(page)).copied).toEqual([message])
  })
}

test('selects the message when it can be neither shared nor copied', async ({ page }) => {
  const { result, field, share } = await createAlbum(page)
  await stubSharing(page, 'missing', 'blocked')
  await share.click()
  await expect(result.getByText('Không sao chép được. Lời nhắn đã được chọn sẵn, hãy sao chép thủ công.')).toBeVisible()
  await expect.poll(() => selectedText(field)).toBe(message)
})

test('keeps the link on screen once it is deleted from the message', async ({ page }) => {
  const { result, field, share } = await createAlbum(page)
  const link = result.getByRole('link', { name: customerLink })
  await expect(link).toHaveCount(0)
  await field.fill('Chào bạn!')
  await expect(link).toBeVisible()
  await stubSharing(page, 'cancelled', 'allowed')
  await share.click()
  await expect.poll(async () => (await sharingLog(page)).shared.length).toBe(1)
  await expect(link).toBeVisible()
  await stubSharing(page, 'missing', 'allowed')
  await share.click()
  await expect(result.getByText('Đã sao chép lời nhắn.', { exact: true })).toBeVisible()
  await expect(result.getByText('Đã sao chép lời nhắn kèm link.')).toHaveCount(0)
  expect((await sharingLog(page)).copied).toEqual(['Chào bạn!'])
  await field.fill(`Chào bạn! ${customerLink}`)
  await expect(link).toHaveCount(0)
  await share.click()
  await expect(result.getByText('Đã sao chép lời nhắn kèm link.')).toBeVisible()
})

test('copies the link alone, and shows it selected when the clipboard is blocked', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  const { result, copyLink } = await createAlbum(page)
  await stubSharing(page, 'completes', 'allowed')
  await copyLink.click()
  await expect(result.getByText('Đã sao chép link khách.')).toBeVisible()
  expect(await sharingLog(page)).toEqual({ shared: [], copied: [customerLink] })
  await stubSharing(page, 'completes', 'blocked')
  await copyLink.click()
  await expect(result.getByText('Không sao chép được. Link đã được chọn sẵn, hãy sao chép thủ công.')).toBeVisible()
  await expect(result.getByRole('link', { name: customerLink })).toBeVisible()
  await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toBe(customerLink)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
})

test('draws the QR code in the browser and sends the link nowhere', async ({ page }) => {
  const { result } = await createAlbum(page)
  const requests: string[] = []
  page.on('request', request => requests.push(`${request.url()} ${request.postData() ?? ''}`))
  const toggle = result.getByRole('button', { name: 'Mã QR', exact: true })
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  const code = result.getByRole('img', { name: 'Mã QR mở album cho khách' })
  await expect(code).toHaveAttribute('src', /^data:image\/png;base64,/)
  expect(requests.filter(entry => entry.includes(token) || !/^(data:|http:\/\/127\.0\.0\.1)/.test(entry))).toEqual([])
  await toggle.click()
  await expect(code).toHaveCount(0)
})

test('the guest admin page offers the same message for a new client link', async ({ page }) => {
  await page.route(`**/api/guest/albums/${albumId}/access`, route => route.fulfill({ json: {} }))
  await page.route(`**/api/guest/albums/${albumId}`, route => route.fulfill({ json: { id: albumId, title: 'Mai & Quang', status: 'PUBLISHED', expiresAt: '2030-01-01T00:00:00Z', canFinalize: true, hasResults: false, settings: { limitKind: 'unlimited', limitMin: null, limitMax: null }, photoCount: 0, selectedCount: 0 } }))
  await page.route(`**/api/guest/albums/${albumId}/photos?*`, route => route.fulfill({ json: { items: [], nextCursor: null, total: 0, selectedCount: 0 } }))
  await page.route(`**/api/guest/albums/${albumId}/share`, route => route.fulfill({ json: { customerToken: token } }))
  await page.goto(`/guest/albums/${albumId}#admin-${adminToken}`)
  await expect(page.getByText('Link này không lấy lại được nếu mất. Sau khi nhận album vào tài khoản, bạn quản lý album trong tài khoản và link quản trị cũ sẽ ngừng hoạt động.')).toBeVisible()
  await page.getByRole('button', { name: 'Cấp link khách mới' }).click()
  await expect(page.getByRole('textbox', { name: 'Lời nhắn gửi khách' })).toHaveValue(message)
  await stubSharing(page, 'missing', 'allowed')
  await page.getByRole('button', { name: 'Gửi cho khách', exact: true }).click()
  await expect(page.getByText('Đã sao chép lời nhắn kèm link.')).toBeVisible()
  expect((await sharingLog(page)).copied).toEqual([message])
})
