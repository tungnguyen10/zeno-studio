import { expect, test, type Page, type Route } from '@playwright/test'

const studioId = '11111111-1111-4111-8111-111111111111'
const otherStudioId = '44444444-4444-4444-8444-444444444444'
const customerToken = 'c'.repeat(43)
const inDays = (days: number) => new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString()
const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

const base = { selectedCount: 0, selectionLimit: null as number | null, limitKind: 'unlimited', limitMin: null, noteCount: 0, previewPhotos: [] as { id: string; sourceFileId: string }[], latestVersionNumber: null as number | null, archivedAt: null, photoCount: 20 }
const albums = [
  { ...base, id: 'a0000000-0000-4000-8000-000000000001', title: 'Đám cưới Lan', status: 'DRAFT', expiresAt: inDays(10) },
  { ...base, id: 'a0000000-0000-4000-8000-000000000002', title: 'Mai & Quang', status: 'PUBLISHED', expiresAt: inDays(2), selectedCount: 12, selectionLimit: 30, limitKind: 'maximum' },
  { ...base, id: 'a0000000-0000-4000-8000-000000000003', title: 'Sinh nhật Bin', status: 'FINALIZED', expiresAt: inDays(20), latestVersionNumber: 2 },
  { ...base, id: 'a0000000-0000-4000-8000-000000000004', title: 'Gia đình Hoa', status: 'DELIVERED', expiresAt: inDays(20) },
  { ...base, id: 'a0000000-0000-4000-8000-000000000005', title: 'Album cũ', status: 'PUBLISHED', expiresAt: inDays(-1) },
]

async function signIn(page: Page, studios = [{ id: studioId, name: 'Studio Mẫu', role: 'owner' }]) {
  await page.route('**/api/auth/get-session', route => json(route, { user: { id: 'owner', name: 'Chủ studio', email: 'owner@example.com', emailVerified: true }, session: { id: 's', userId: 'owner' } }))
  await page.route('**/api/studio', route => json(route, { studios }))
}

test.describe('studio dashboard', () => {
  test('shows next steps, filters by status and searches without accents', async ({ page }) => {
    await signIn(page)
    await page.route(`**/api/studio/${studioId}/albums`, route => json(route, { albums }))
    await page.goto('/studio?view=all')

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('1 album sẵn sàng để chốt')
    await expect(page.locator('tbody tr')).toHaveCount(5)
    const filters = page.getByRole('group', { name: 'Lọc album theo trạng thái' })
    await expect(filters.getByRole('button', { name: /Tất cả/ })).toContainText('5')
    await expect(filters.getByRole('button', { name: /Hết hạn/ })).toContainText('1')

    const picking = page.getByRole('row').filter({ hasText: 'Mai & Quang' })
    await expect(picking).toContainText('Khách đã chọn 12/30 ảnh')
    await expect(picking).toContainText('Còn 2 ngày')
    await expect(picking.getByRole('link', { name: 'Xem & chốt ảnh' })).toHaveAttribute('href', `/studio/albums/${albums[1]!.id}?studio=${studioId}`)

    const finalized = page.getByRole('row').filter({ hasText: 'Sinh nhật Bin' })
    await expect(finalized).toContainText('phiên bản 2')
    await expect(finalized.getByRole('link', { name: 'Xem kết quả' })).toHaveAttribute('href', `/studio/albums/${albums[2]!.id}/results?studio=${studioId}`)

    const expired = page.getByRole('row').filter({ hasText: 'Album cũ' })
    await expect(expired).toContainText('Đã hết hạn')
    await expect(expired.getByRole('button', { name: 'Sao chép link khách' })).toHaveCount(0)

    await filters.getByRole('button', { name: /Đã chốt/ }).click()
    await expect(page.locator('tbody tr')).toHaveCount(1)
    await expect(page.getByText('Hiển thị 1/5 album')).toBeVisible()

    await filters.getByRole('button', { name: /Tất cả/ }).click()
    await page.getByRole('searchbox', { name: 'Tìm album theo tên' }).fill('dam cuoi')
    await expect(page.locator('tbody tr')).toHaveCount(1)
    await expect(page.locator('tbody tr')).toContainText('Đám cưới Lan')

    await page.getByRole('searchbox', { name: 'Tìm album theo tên' }).fill('không có')
    await expect(page.getByText('Không có album phù hợp')).toBeVisible()
    await page.getByRole('button', { name: 'Xóa bộ lọc' }).click()
    await expect(page.locator('tbody tr')).toHaveCount(5)
  })

  test('keeps the status filter and search in the URL across a reload', async ({ page }) => {
    await signIn(page)
    await page.route(`**/api/studio/${studioId}/albums`, route => json(route, { albums }))
    await page.goto('/studio?view=all')
    const filters = page.getByRole('group', { name: 'Lọc album theo trạng thái' })
    await filters.getByRole('button', { name: /Đã chốt/ }).click()
    await page.getByRole('searchbox', { name: 'Tìm album theo tên' }).fill('bin')
    await expect(page).toHaveURL(/status=FINALIZED/)
    await expect(page).toHaveURL(/q=bin/)

    await page.reload()
    await expect(filters.getByRole('button', { name: /Đã chốt/ })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('searchbox', { name: 'Tìm album theo tên' })).toHaveValue('bin')
    await expect(page.locator('tbody tr')).toHaveCount(1)
    await expect(page.getByRole('link', { name: 'Sinh nhật Bin' })).toHaveAttribute('href', `/studio/albums/${albums[2]!.id}?studio=${studioId}`)
  })

  test('shows an empty state with a create action', async ({ page }) => {
    await signIn(page)
    await page.route(`**/api/studio/${studioId}/albums`, route => json(route, { albums: [] }))
    await page.goto('/studio')
    await expect(page.getByRole('heading', { name: 'Chưa có album nào' })).toBeVisible()
    await page.getByRole('button', { name: 'Tạo album đầu tiên' }).click()
    await expect(page.getByRole('dialog', { name: 'Tạo album từ Google Drive' })).toBeVisible()
  })

  test('switches between studios and keeps the selection in the URL', async ({ page }) => {
    await signIn(page, [{ id: studioId, name: 'Studio Một', role: 'owner' }, { id: otherStudioId, name: 'Studio Hai', role: 'manager' }])
    await page.route(`**/api/studio/${studioId}/albums`, route => json(route, { albums: [albums[0]] }))
    await page.route(`**/api/studio/${otherStudioId}/albums`, route => json(route, { albums: [albums[2]] }))
    await page.goto('/studio?view=all')
    await expect(page.locator('tbody tr')).toContainText('Đám cưới Lan')

    await page.getByRole('combobox', { name: 'Chọn studio' }).click()
    await page.getByRole('option', { name: 'Studio Hai' }).click()
    // The other studio opens on its own overview.
    await expect(page.getByRole('link', { name: /Sinh nhật Bin/ })).toBeVisible()
    await expect(page).toHaveURL(new RegExp(`studio=${otherStudioId}`))
    await expect(page.getByRole('link', { name: 'Thành viên' })).toHaveAttribute('href', `/studio/members?studio=${otherStudioId}`)
  })

  test('does not overflow horizontally on a narrow phone', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 780 })
    await signIn(page, [{ id: studioId, name: 'Studio có một cái tên rất rất dài để kiểm tra', role: 'owner' }])
    await page.route(`**/api/studio/${studioId}/albums`, route => json(route, { albums: [{ ...albums[1], title: 'Tên album rất dài '.repeat(8) }, albums[2]!] }))
    await page.goto('/studio?view=all')
    await expect(page.getByRole('article')).toHaveCount(2)
    const statusFilters = page.getByRole('group', { name: 'Lọc album theo trạng thái' })
    for (const width of [320, 360, 384]) {
      await page.setViewportSize({ width, height: 780 })
      const filterOverflow = await statusFilters.evaluate(element => element.scrollWidth - element.clientWidth)
      expect(filterOverflow).toBeLessThanOrEqual(0)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow).toBeLessThanOrEqual(0)
    }
  })
})

const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="10"><rect width="8" height="10" fill="#789"/></svg>'
const photos = (name: string, count: number) => Array.from({ length: count }, (_, index) => ({ id: `${name}-${index}`, sourceFileId: `${name}-${index}` }))
const album = (number: number, over: Partial<typeof base> & { title: string; status: string; expiresAt: string }) =>
  ({ ...base, id: `c0000000-0000-4000-8000-${String(number).padStart(12, '0')}`, ...over })
const picking = (number: number, title: string, days: number, chosen: number, limit: number, notes = 0) => album(number, {
  title, status: 'PUBLISHED', expiresAt: inDays(days), selectedCount: chosen, selectionLimit: limit, limitKind: 'maximum', noteCount: notes,
  previewPhotos: photos(`p${number}`, Math.min(10, chosen)),
})
// The API order: newest first.
const studio = [
  picking(1, 'Thu & Nam', 3, 28, 40, 6),
  picking(2, 'Mai & Quang', 2, 45, 50, 18),
  picking(3, 'Bin', 16, 4, 20),
  album(4, { title: 'Lan', status: 'DRAFT', expiresAt: inDays(30), photoCount: 310, previewPhotos: photos('cover4', 1) }),
  album(5, { title: 'Vy & Khoa', status: 'FINALIZED', expiresAt: inDays(20), previewPhotos: photos('cover5', 1) }),
  album(6, { title: 'My & Tuan', status: 'DELIVERED', expiresAt: inDays(20) }),
  album(7, { title: 'Nga & Phuc', status: 'PUBLISHED', expiresAt: inDays(-1), previewPhotos: photos('cover7', 1) }),
]

async function openOverview(page: Page, albums: unknown[], role = 'owner', path = '/studio') {
  await page.route('https://drive.google.com/thumbnail**', route => route.request().url().includes('p2-1&')
    ? route.fulfill({ status: 404 })
    : route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg }))
  await signIn(page, [{ id: studioId, name: 'Studio Mẫu', role }])
  await page.route(`**/api/studio/${studioId}/albums`, route => json(route, { albums }))
  await page.goto(path)
}

const section = (page: Page, name: string) => page.getByRole('region', { name })
const item = (page: Page, title: string) => page.getByRole('listitem').filter({ has: page.getByRole('link', { name: title, exact: true }) })

test.describe('studio overview', () => {
  test('leads with the albums to finalize, then the waiting and finished ones', async ({ page }) => {
    await openOverview(page, studio)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('2 album sẵn sàng để chốt')
    const tabs = page.getByRole('navigation', { name: 'Chọn album hiển thị' })
    await expect(tabs.getByRole('button')).toHaveText(['Tổng quan', 'Sẵn sàng chốt 2', 'Sắp hết hạn 2', 'Tất cả album 7'])

    const ready = section(page, 'Sẵn sàng chốt')
    await expect(ready.getByRole('heading', { level: 3 })).toHaveText(['Mai & Quang', 'Thu & Nam'])
    const first = item(page, 'Mai & Quang')
    await expect(first).toContainText('45/50 đã chọn')
    await expect(first).toContainText('18 ghi chú')
    await expect(first).toContainText('Còn 2 ngày')
    await expect(first.getByRole('link', { name: 'Chốt 45 ảnh' })).toHaveAttribute('href', `/studio/albums/${studio[1]!.id}?studio=${studioId}`)
    await expect(first.getByRole('button', { name: 'Sao chép link khách' })).toBeVisible()
    await expect(first.getByRole('button', { name: `Tùy chọn Mai & Quang` })).toBeVisible()

    // The strip is decoration: nine of ten frames, one of them a photo that fails to load.
    const strip = first.locator('[data-strip]')
    await expect(strip).toHaveAttribute('aria-hidden', 'true')
    await expect(strip.locator('> *')).toHaveCount(10)
    await expect(strip.locator('img')).toHaveCount(8)
    // The photo that failed stays a chosen frame: only the tenth is still open.
    await expect(strip.locator('[data-frame="chosen"]')).toHaveCount(1)
    await expect(strip.locator('[data-frame="open"]')).toHaveCount(1)
    await expect(strip.locator('.border-dashed')).toHaveCount(1)
    await expect(strip.locator('img').first()).toHaveAttribute('loading', 'lazy')
    await expect(strip.locator('img').first()).toHaveAttribute('alt', '')
    await expect(strip.locator('img').first()).toHaveAttribute('src', /thumbnail\?id=p2-0&sz=w400$/)

    const waiting = section(page, 'Đang chờ khách hoặc chưa gửi')
    await expect(waiting.getByRole('heading', { level: 3 })).toHaveText(['Bin', 'Lan'])
    await expect(item(page, 'Bin')).toContainText('4/20 đã chọn')
    await expect(item(page, 'Bin').locator('[data-strip] img')).toHaveCount(2)
    // A draft has no picks: its cover must not pass for one.
    await expect(item(page, 'Lan')).toContainText('310 ảnh, chưa gửi')
    await expect(item(page, 'Lan').locator('[data-strip] img')).toHaveCount(0)
    await expect(item(page, 'Lan').getByRole('button', { name: 'Xuất bản' })).toBeVisible()

    const finished = section(page, 'Đã kết thúc')
    await expect(finished.getByRole('link')).toHaveCount(3)
    await expect(finished.getByRole('link', { name: /Nga & Phuc/ })).toContainText('Hết hạn')
    await expect(finished.getByRole('link', { name: /Vy & Khoa/ })).toHaveAttribute('href', `/studio/albums/${studio[4]!.id}?studio=${studioId}`)
  })

  test('shows every chosen frame as chosen when the limit is below ten', async ({ page }) => {
    await openOverview(page, [picking(11, 'Đủ ảnh', 16, 8, 8), picking(12, 'Đang chọn', 20, 3, 5)])
    const full = item(page, 'Đủ ảnh').locator('[data-strip]')
    await expect(full.locator('[data-frame="photo"]')).toHaveCount(8)
    await expect(full.locator('[data-frame="chosen"]')).toHaveCount(2)
    await expect(full.locator('[data-frame="open"]')).toHaveCount(0)
    await expect(full.locator('.border-dashed')).toHaveCount(0)

    const part = item(page, 'Đang chọn').locator('[data-strip]')
    await expect(part.locator('[data-frame="photo"]')).toHaveCount(3)
    await expect(part.locator('[data-frame="chosen"]')).toHaveCount(3)
    await expect(part.locator('[data-frame="open"]')).toHaveCount(4)
    await expect(part.locator('.border-dashed')).toHaveCount(4)
  })

  test('asks for thumbnails no larger than each strip shows them', async ({ page }) => {
    await openOverview(page, studio)
    const source = (title: string) => item(page, title).locator('[data-strip] img').first()
    await expect(source('Mai & Quang')).toHaveAttribute('src', /&sz=w400$/)
    await expect(source('Thu & Nam')).toHaveAttribute('src', /&sz=w400$/)
    await expect(source('Bin')).toHaveAttribute('src', /&sz=w160$/)
    const covers = section(page, 'Đã kết thúc')
    await expect(covers.locator('img').first()).toHaveAttribute('src', /&sz=w480$/)
    // An album without a cover shows a plain box, not the dashes of an unchosen frame.
    await expect(covers.getByRole('link', { name: /My & Tuan/ }).locator('.border-dashed')).toHaveCount(0)
  })

  test('opens the share dialog with the reminder from "Nhắc khách"', async ({ page }) => {
    await page.route(`**/api/studio/${studioId}/albums/${studio[2]!.id}/share`, route => json(route, { customerToken }))
    await openOverview(page, studio)
    await item(page, 'Bin').getByRole('button', { name: 'Nhắc khách' }).click()
    const dialog = page.getByRole('dialog', { name: 'Chia sẻ Bin' })
    await expect(dialog.getByRole('button', { name: 'Sao chép link kèm lời nhắn' })).toBeVisible()
    await expect(dialog.getByRole('link', { name: /album\/.*token=/ })).toBeVisible()
  })

  test('says something true with a single draft', async ({ page }) => {
    await openOverview(page, [studio[3]!])
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Chưa có album nào sẵn sàng để chốt')
    await expect(section(page, 'Sẵn sàng chốt')).toHaveCount(0)
    await expect(section(page, 'Đã kết thúc')).toHaveCount(0)
    await expect(item(page, 'Lan').getByRole('button', { name: 'Xuất bản' })).toBeVisible()
  })

  test('stays usable with 200 albums', async ({ page }) => {
    const many = Array.from({ length: 200 }, (_, index) => index % 2
      ? picking(100 + index, `Album ${index}`, 20, 2, 30)
      : { ...studio[4]!, id: `d0000000-0000-4000-8000-${String(index).padStart(12, '0')}`, title: `Album ${index}`, photoCount: 10000 })
    await openOverview(page, [studio[1]!, ...many])
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('1 album sẵn sàng để chốt')
    await expect(section(page, 'Đang chờ khách hoặc chưa gửi').getByRole('heading', { level: 3 })).toHaveCount(100)
    await expect(section(page, 'Đã kết thúc').getByRole('link')).toHaveCount(100)
    await expect(page.locator('main img:not([loading="lazy"])')).toHaveCount(0)
    // The last cover of the row is reachable with the keyboard and scrolls into view.
    const covers = section(page, 'Đã kết thúc').getByRole('link')
    await covers.nth(98).focus()
    await page.keyboard.press('Tab')
    await expect(covers.last()).toBeFocused()
    await expect(covers.last()).toBeInViewport()
  })

  test('offers a retoucher no action it cannot use', async ({ page }) => {
    await openOverview(page, studio, 'retoucher')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('2 album sẵn sàng để chốt')
    for (const name of [/Tạo album/, /Chốt \d+ ảnh/, /Nhắc khách/, /Sao chép link khách/, /Xuất bản/, /Tùy chọn/]) {
      await expect(page.locator('main').getByRole('button', { name })).toHaveCount(0)
      await expect(page.locator('main').getByRole('link', { name })).toHaveCount(0)
    }
    await expect(item(page, 'Mai & Quang').getByRole('link', { name: 'Chi tiết' })).toBeVisible()
    await expect(item(page, 'Mai & Quang').locator('[data-strip] img')).toHaveCount(8)

    await page.goto('/studio?view=all')
    await expect(page.locator('tbody tr')).toHaveCount(7)
    await expect(page.locator('tbody').getByRole('link', { name: 'Xem & chốt ảnh' })).toHaveCount(0)
  })

  test('lets a member remind and copy but not finalize or publish', async ({ page }) => {
    await openOverview(page, studio, 'member')
    await expect(item(page, 'Bin').getByRole('button', { name: 'Nhắc khách' })).toBeVisible()
    await expect(item(page, 'Mai & Quang').getByRole('button', { name: 'Sao chép link khách' })).toBeVisible()
    for (const name of [/Chốt \d+ ảnh/, /Xuất bản/, /Tùy chọn/]) {
      await expect(page.locator('main').getByRole('button', { name })).toHaveCount(0)
      await expect(page.locator('main').getByRole('link', { name })).toHaveCount(0)
    }
  })

  test('lists matching albums while searching and returns when the search is cleared', async ({ page }) => {
    await openOverview(page, studio)
    const search = page.getByRole('searchbox', { name: 'Tìm album theo tên' })
    await search.fill('quang')
    await expect(page.locator('tbody tr')).toHaveCount(1)
    await expect(page).toHaveURL(/q=quang/)
    await expect(section(page, 'Sẵn sàng chốt')).toHaveCount(0)
    await expect(search).toBeFocused()
    await search.fill('')
    await expect(section(page, 'Sẵn sàng chốt')).toBeVisible()
  })

  test('opens an old status link as the filtered list and filters the tabs', async ({ page }) => {
    await openOverview(page, studio, 'owner', '/studio?status=FINALIZED&view=bogus&sort=nope')
    await expect(page.locator('tbody tr')).toHaveCount(1)
    await expect(page.getByRole('button', { name: /^Tất cả album/ })).toHaveAttribute('aria-pressed', 'true')

    await page.getByRole('button', { name: /^Sắp hết hạn/ }).click()
    await expect(page.locator('tbody tr th')).toContainText(['Mai & Quang', 'Thu & Nam'])
    await expect(page).toHaveURL(/view=expiring/)
    await expect(page).not.toHaveURL(/status=/)
    await page.getByRole('button', { name: 'Tổng quan' }).click()
    await expect(section(page, 'Sẵn sàng chốt')).toBeVisible()
    await expect(page).not.toHaveURL(/view=/)
  })

  test('comes back to the same list from an album and its results', async ({ page }) => {
    const id = studio[4]!.id
    await page.route(`**/api/studio/${studioId}/albums/${id}`, route => json(route, {
      id, title: 'Vy & Khoa', status: 'FINALIZED', currentCycle: 1, expiresAt: inDays(5), canFinalize: true, hasResults: true, previousCount: 0,
      settings: { limitKind: 'unlimited', limitMin: null, limitMax: null }, photoCount: 0, selectedCount: 0,
    }))
    await page.route(`**/api/studio/${studioId}/albums/${id}/photos?*`, route => json(route, { items: [], nextCursor: null, total: 0, selectedCount: 0 }))
    const versionId = 'd0000000-0000-4000-8000-000000000001'
    await page.route(`**/api/studio/${studioId}/albums/${id}/results*`, route => json(route, { selectionVersionId: versionId, versionNumber: 1, finalizedAt: '2026-10-17T00:00:00Z', total: 1, notesCount: 0, items: [{ photoId: 'p', filename: '01.jpg', notes: [] }], nextCursor: null }))
    await page.route(`**/api/studio/${studioId}/albums/${id}/selections/${versionId}/filter-manifest`, route => json(route, { albumId: id, selectionVersionId: versionId, versionNumber: 1, finalizedAt: '2026-10-17T00:00:00Z', items: [{ photoId: 'p', originalFilename: '01.jpg', notes: [] }] }))
    await openOverview(page, studio, 'owner', '/studio?view=all&status=FINALIZED&q=vy&sort=name')
    const expectSameList = async () => {
      await expect(page.getByRole('button', { name: /^Tất cả album/ })).toHaveAttribute('aria-pressed', 'true')
      await expect(page.getByRole('searchbox', { name: 'Tìm album theo tên' })).toHaveValue('vy')
      await expect(page.getByRole('combobox', { name: 'Sắp xếp album' })).toContainText('Tên A–Z')
      await expect(page.getByRole('group', { name: 'Lọc album theo trạng thái' }).getByRole('button', { name: /Đã chốt/ })).toHaveAttribute('aria-pressed', 'true')
    }
    await expectSameList()

    await page.locator('tbody').getByRole('link', { name: 'Vy & Khoa' }).click()
    await page.getByRole('link', { name: /Xem kết quả/ }).first().click()
    await page.getByRole('link', { name: 'Lọc ảnh gốc' }).click()
    await expect(page).toHaveURL(new RegExp(`/albums/${id}/filter`))
    await page.getByRole('link', { name: '← Ảnh đã chốt' }).click()
    await page.getByRole('link', { name: '← Chi tiết album' }).click()
    await page.getByRole('link', { name: '← Album' }).click()
    await expectSameList()
  })

  test('starts clean after switching studios', async ({ page }) => {
    await signIn(page, [{ id: studioId, name: 'Studio Một', role: 'owner' }, { id: otherStudioId, name: 'Studio Hai', role: 'owner' }])
    await page.route(`**/api/studio/${studioId}/albums`, route => json(route, { albums: studio }))
    await page.route(`**/api/studio/${otherStudioId}/albums`, route => json(route, { albums: [studio[1]] }))
    await page.goto('/studio?view=all&status=PUBLISHED&q=quang&sort=name')
    await page.getByRole('combobox', { name: 'Chọn studio' }).click()
    await page.getByRole('option', { name: 'Studio Hai' }).click()
    await expect(section(page, 'Sẵn sàng chốt')).toBeVisible()
    await expect(page).toHaveURL(new RegExp(`/studio\\?studio=${otherStudioId}$`))
    await expect(page.getByRole('searchbox', { name: 'Tìm album theo tên' })).toHaveValue('')
  })

  test('keeps the current tab in sight on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 })
    await openOverview(page, studio, 'owner', '/studio?view=all')
    await expect(page.getByRole('button', { name: /^Tất cả album/ })).toBeInViewport({ ratio: 0.9 })
  })

  test('brings the current tab back when it is hidden on the left', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 })
    await openOverview(page, studio)
    await expect(section(page, 'Sẵn sàng chốt')).toBeVisible()
    await page.getByRole('button', { name: /^Tất cả album/ }).click()
    await expect(page.getByRole('button', { name: 'Tổng quan' })).not.toBeInViewport({ ratio: 0.9 })
    // The header link changes the current tab without a press on the tabs themselves.
    await page.getByRole('navigation', { name: 'Điều hướng studio' }).getByRole('link', { name: 'Album', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Tổng quan' })).toBeInViewport({ ratio: 0.9 })
  })

  test('keeps the focus ring of a header link inside the scrolling row', async ({ page }) => {
    await openOverview(page, studio)
    const link = page.getByRole('navigation', { name: 'Điều hướng studio' }).getByRole('link', { name: 'Thành viên' })
    await page.getByRole('navigation', { name: 'Điều hướng studio' }).getByRole('link', { name: 'Album', exact: true }).focus()
    await page.keyboard.press('Tab')
    await expect(link).toBeFocused()
    // The row scrolls, so it clips whatever a link draws outside of it.
    expect(await link.evaluate(element => {
      const style = getComputedStyle(element)
      const reach = Math.max(0, parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset))
      const row = element.closest('nav')!.getBoundingClientRect()
      const box = element.getBoundingClientRect()
      return style.outlineStyle !== 'none' && box.top - reach >= row.top && box.bottom + reach <= row.bottom
    })).toBe(true)
  })

  test('keeps the current header link in sight on a very narrow phone', async ({ page }) => {
    await page.setViewportSize({ width: 240, height: 800 })
    await page.route(`**/api/studio/${studioId}/members`, route => json(route, { members: [], invitations: [] }))
    await openOverview(page, studio, 'owner', `/studio/analytics?studio=${studioId}`)
    const current = page.getByRole('navigation', { name: 'Điều hướng studio' }).locator('[aria-current="page"]')
    await expect(current).toHaveText('Thống kê')
    await expect(current).toBeInViewport({ ratio: 0.9 })
  })

  test('names the repeated share buttons after their album', async ({ page }) => {
    await openOverview(page, studio)
    await expect(page.getByRole('button', { name: 'Nhắc khách: Bin', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Sao chép link khách: Mai & Quang', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Sao chép link khách: Thu & Nam', exact: true })).toBeVisible()
  })

  test('gives a finished album without a picture a plain cover', async ({ page }) => {
    await openOverview(page, studio)
    const cover = section(page, 'Đã kết thúc').getByRole('link', { name: /My & Tuan/ }).locator('[data-strip] > *')
    await expect(cover).toHaveAttribute('data-frame', 'blank')
  })

  test.describe('on a dense screen', () => {
    test.use({ deviceScaleFactor: 2 })

    test('loads sharper thumbnails where the small strips are wide', async ({ page }) => {
      await page.setViewportSize({ width: 600, height: 800 })
      await openOverview(page, studio)
      const thumbnail = item(page, 'Bin').locator('[data-strip] img').first()
      await thumbnail.scrollIntoViewIfNeeded()
      await expect.poll(() => thumbnail.evaluate((image: HTMLImageElement) => image.currentSrc)).toMatch(/&sz=w320$/)
    })

    test('keeps the small thumbnails where the small strips are narrow', async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      await openOverview(page, studio)
      const thumbnail = item(page, 'Bin').locator('[data-strip] img').first()
      await thumbnail.scrollIntoViewIfNeeded()
      await expect.poll(() => thumbnail.evaluate((image: HTMLImageElement) => image.currentSrc)).toMatch(/&sz=w160$/)
    })
  })

  test('does not overflow on any width', async ({ page }) => {
    await openOverview(page, [{ ...studio[1]!, title: 'Tên album rất dài '.repeat(8) }, { ...studio[2]!, title: 'Khôngcódấucách'.repeat(8) }, ...studio.slice(3)])
    await expect(section(page, 'Sẵn sàng chốt')).toBeVisible()
    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 800 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${width}px`).toBeLessThanOrEqual(0)
    }
  })
})

test.describe('create album dialog', () => {
  test('creates a draft, publishes it from the dialog and returns focus on Escape', async ({ page }) => {
    await signIn(page)
    let created: unknown
    let listed = [] as typeof albums
    let published = 0
    const newAlbum = { ...base, id: 'b0000000-0000-4000-8000-000000000001', title: 'Album mới', status: 'DRAFT', expiresAt: inDays(15), photoCount: 3, selectionLimit: 40 }
    await page.route(`**/api/studio/${studioId}/albums`, route => {
      if (route.request().method() === 'POST') {
        created = route.request().postDataJSON()
        listed = [newAlbum] as typeof albums
        return json(route, { album: newAlbum })
      }
      return json(route, { albums: listed })
    })
    await page.route(`**/api/studio/${studioId}/albums/${newAlbum.id}/publish`, route => {
      published++
      listed = [{ ...newAlbum, status: 'PUBLISHED' }] as typeof albums
      return json(route, { customerToken })
    })
    await page.goto('/studio?view=all')

    const open = page.getByRole('button', { name: 'Tạo album', exact: true })
    await open.click()
    const dialog = page.getByRole('dialog', { name: 'Tạo album từ Google Drive' })
    await expect(dialog.getByLabel('Tên album')).toBeFocused()
    await dialog.getByLabel('Tên album').fill('Album mới')
    await dialog.getByLabel('Link folder Drive').fill('https://drive.google.com/drive/folders/abc')
    await dialog.getByLabel('Tối đa ảnh chọn').fill('40')
    await dialog.getByRole('combobox', { name: 'Hạn album' }).click()
    await dialog.getByRole('option', { name: '15 ngày' }).click()
    await dialog.getByRole('button', { name: 'Tạo album nháp' }).click()

    const done = page.getByRole('dialog', { name: 'Album đã được tạo' })
    await expect(done).toBeVisible()
    expect(created).toEqual({ title: 'Album mới', folderUrl: 'https://drive.google.com/drive/folders/abc', expiresInDays: 15, limit: { kind: 'maximum', count: 40 } })
    await expect(page.getByRole('row').filter({ hasText: 'Album mới' })).toContainText('Nháp')

    await done.getByRole('button', { name: 'Xuất bản' }).click()
    await expect(done.getByRole('link', { name: /album\/.*token=/ })).toHaveAttribute('href', `http://127.0.0.1:43627/album/${newAlbum.id}?token=${customerToken}`)
    expect(published).toBe(1)
    await expect(page.getByRole('row').filter({ hasText: 'Album mới' })).toContainText('Khách đang chọn')

    await page.keyboard.press('Escape')
    await expect(done).toBeHidden()
    await expect(open).toBeFocused()
  })

  test('shows the server error and keeps the form', async ({ page }) => {
    await signIn(page)
    await page.route(`**/api/studio/${studioId}/albums`, route => route.request().method() === 'POST'
      ? json(route, { statusMessage: 'Thư mục Drive không có ảnh có thể sử dụng', data: { code: 'drive.empty' } }, 400)
      : json(route, { albums: [] }))
    await page.goto('/studio')
    await page.getByRole('button', { name: 'Tạo album đầu tiên' }).click()
    const dialog = page.getByRole('dialog', { name: 'Tạo album từ Google Drive' })
    await dialog.getByLabel('Tên album').fill('Lỗi')
    await dialog.getByLabel('Link folder Drive').fill('https://drive.google.com/drive/folders/abc')
    await dialog.getByRole('button', { name: 'Tạo album nháp' }).click()
    await expect(dialog.getByRole('alert')).toContainText('Thư mục Drive không có ảnh có thể sử dụng')
    await expect(dialog.getByLabel('Tên album')).toHaveValue('Lỗi')
  })
})

test.describe('studio members', () => {
  const members = [{ userId: 'owner', email: 'owner@example.com', role: 'owner' }, { userId: 'u2', email: 'retoucher@example.com', role: 'retoucher' }]
  const invitations = [{ id: 'i1', email: 'new@example.com', role: 'member', expiresAt: inDays(5), acceptedAt: null, revokedAt: null }]

  test('asks for confirmation before removing a member or revoking an invitation', async ({ page }) => {
    await signIn(page)
    let removed = 0
    let revoked = 0
    await page.route(`**/api/studio/${studioId}/members`, route => json(route, { members }))
    await page.route(`**/api/studio/${studioId}/invitations`, route => json(route, { invitations }))
    await page.route(`**/api/studio/${studioId}/members/u2`, route => { removed++; return json(route, { ok: true }) })
    await page.route(`**/api/studio/${studioId}/invitations/i1`, route => { revoked++; return json(route, { ok: true }) })
    await page.goto(`/studio/members?studio=${studioId}`)

    await expect(page.getByRole('heading', { name: 'Mời người mới' })).toBeVisible()
    await expect(page.getByText('Thành viên · Hết hạn')).toBeVisible()

    await page.getByRole('button', { name: 'Thu hồi', exact: true }).click()
    const confirm = page.getByRole('dialog', { name: 'Thu hồi quyền thành viên?' })
    await expect(confirm).toContainText('retoucher@example.com')
    await confirm.getByRole('button', { name: 'Hủy' }).click()
    await expect(confirm).toBeHidden()
    expect(removed).toBe(0)

    await page.getByRole('button', { name: 'Thu hồi', exact: true }).click()
    await confirm.getByRole('button', { name: 'Thu hồi', exact: true }).click()
    await expect.poll(() => removed).toBe(1)

    await page.getByRole('button', { name: 'Thu hồi lời mời' }).click()
    await page.getByRole('dialog', { name: 'Thu hồi lời mời?' }).getByRole('button', { name: 'Thu hồi lời mời' }).click()
    await expect.poll(() => revoked).toBe(1)
  })

  test('hides member management from roles that cannot manage', async ({ page }) => {
    await signIn(page, [{ id: studioId, name: 'Studio Mẫu', role: 'member' }])
    await page.goto(`/studio/members?studio=${studioId}`)
    await expect(page.getByText('Bạn không có quyền quản lý thành viên của studio này.')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Mời người mới' })).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Thành viên' })).toHaveCount(0)
  })
})

test.describe('studio album detail', () => {
  test('offers publish and share from the detail page and keeps the studio on the way back', async ({ page }) => {
    await signIn(page)
    const albumId = albums[1]!.id
    await page.route(`**/api/studio/${studioId}/albums/${albumId}`, route => json(route, {
      id: albumId, title: 'Mai & Quang', status: 'PUBLISHED', expiresAt: inDays(5), canFinalize: true, hasResults: false, previousCount: 0,
      settings: { limitKind: 'maximum', limitMin: null, limitMax: 30 }, photoCount: 0, selectedCount: 0,
    }))
    await page.route(`**/api/studio/${studioId}/albums/${albumId}/photos?*`, route => json(route, { items: [], nextCursor: null, total: 0, selectedCount: 0 }))
    await page.route(`**/api/studio/${studioId}/albums/${albumId}/share`, route => json(route, { customerToken }))
    await page.goto(`/studio/albums/${albumId}?studio=${studioId}`)

    await expect(page.getByRole('heading', { name: 'Mai & Quang' })).toBeVisible()
    const steps = page.getByRole('list', { name: 'Tiến trình album' })
    await expect(steps.getByRole('listitem').filter({ hasText: 'Khách chọn ảnh' })).toHaveAttribute('aria-current', 'step')
    await page.getByRole('button', { name: 'Sao chép link khách' }).click()
    await page.getByRole('button', { name: 'Link và mã QR' }).click()
    await expect(page.getByRole('dialog', { name: 'Chia sẻ Mai & Quang' }).getByRole('link', { name: /album\/.*token=/ })).toHaveAttribute('href', `http://127.0.0.1:43627/album/${albumId}?token=${customerToken}`)
    // Studio share actions keep the icon-only copy button.
    await expect(page.getByRole('button', { name: 'Sao chép lại link' })).toHaveText('')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('link', { name: '← Album' })).toHaveAttribute('href', `/studio?studio=${studioId}`)
  })
})
