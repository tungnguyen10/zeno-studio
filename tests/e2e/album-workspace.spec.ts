import { expect, test, type Page } from '@playwright/test'

const studioId = '33333333-3333-4333-8333-333333333333'
const albumId = '44444444-4444-4444-8444-444444444444'
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000"><rect width="800" height="1000" fill="#cfd8c8"/></svg>'
const photos = Array.from({ length: 12 }, (_, index) => ({
  id: `55555555-5555-4555-8555-${String(index).padStart(12, '0')}`,
  sourceFileId: `drive-${index}`,
  filename: index === 1 ? 'Untitled Session0001 rất dài để kiểm tra cắt tên file trên mobile.jpg' : `DSC0${4300 + index}.jpg`,
  width: index % 4 === 0 ? 1500 : 800, height: 1000, sortOrder: index, selected: index % 3 === 0,
}))

const viewports = [
  { name: 'mobile', viewport: { width: 390, height: 844 } },
  { name: 'tablet', viewport: { width: 820, height: 1180 } },
  { name: 'desktop', viewport: { width: 1440, height: 900 } },
]

test('studio thumbnails fall back to the existing authenticated image route', async ({ page }) => {
  const proxied: string[] = []
  await page.route('https://drive.google.com/thumbnail**', route => route.fulfill({ status: 429, body: 'Rate limited' }))
  await page.route(`**/api/studio/${studioId}/albums/${albumId}/photos/${photos[0]!.id}/image`, route => {
    proxied.push(route.request().url())
    return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg })
  })
  await page.route(`**/api/studio/${studioId}/albums/${albumId}`, route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
    id: albumId, title: 'Album ảnh', status: 'FINALIZED', expiresAt: '2030-01-01T00:00:00Z', canFinalize: true,
    hasResults: true, previousCount: 0, settings: { limitKind: 'unlimited', limitMin: null, limitMax: null }, photoCount: 1, selectedCount: 0,
  }) }))
  await page.route(`**/api/studio/${studioId}/albums/${albumId}/photos?*`, route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
    items: [{ ...photos[0], previouslyFinalized: false }], nextCursor: null, total: 1, selectedCount: 0,
  }) }))
  await page.goto(`/studio/albums/${albumId}?studio=${studioId}`)
  await expect.poll(() => proxied.length).toBe(1)
  await expect(page.getByText('Không tải được ảnh', { exact: true })).toHaveCount(0)
})

for (const { name, viewport } of viewports) {
  test.describe(`studio album workspace on ${name}`, () => {
    test.use({ viewport })

    test('shows the previous final set and lets the studio keep or replace it after reopening', async ({ page }) => {
      let albumStatus = 'FINALIZED'
      let finalizeBody: unknown
      const prior = photos[0]!
      const replacement = photos[1]!
      await page.route('https://drive.google.com/thumbnail**', route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg }))
      await page.route(`**/api/studio/${studioId}/albums/${albumId}`, route => route.fulfill({
        status: 200, contentType: 'application/json', body: JSON.stringify({
          id: albumId, title: 'Mochi', status: albumStatus, expiresAt: '2030-01-01T00:00:00Z', canFinalize: true,
          hasResults: true, previousCount: 1,
          settings: { limitKind: 'maximum', limitMin: null, limitMax: 20 }, photoCount: photos.length, selectedCount: albumStatus === 'PUBLISHED' ? 1 : 4,
        }),
      }))
      await page.route(`**/api/studio/${studioId}/albums/${albumId}/photos?*`, route => {
        const filter = new URL(route.request().url()).searchParams.get('filter')
        const all = photos.map(photo => ({ ...photo, selected: albumStatus === 'PUBLISHED' ? photo.id === prior.id : photo.selected, previouslyFinalized: photo.id === prior.id }))
        const items = filter === 'previous' ? all.filter(photo => photo.previouslyFinalized) : filter === 'selected' ? all.filter(photo => photo.selected) : all
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items, nextCursor: null, total: photos.length, selectedCount: albumStatus === 'PUBLISHED' ? 1 : 4 }) })
      })
      await page.route(`**/api/studio/${studioId}/albums/${albumId}/reopen`, route => {
        albumStatus = 'PUBLISHED'
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ cycle: 2 }) })
      })
      await page.route(`**/api/studio/${studioId}/albums/${albumId}/finalize`, route => {
        finalizeBody = route.request().postDataJSON()
        albumStatus = 'FINALIZED'
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ versionNumber: 2, count: 1 }) })
      })
      await page.goto(`/studio/albums/${albumId}?studio=${studioId}`)
      await page.getByRole('button', { name: 'Bộ đã chốt 1' }).click()
      await expect(page.getByRole('list', { name: 'Ảnh trong album' }).getByRole('listitem')).toHaveCount(1)
      await expect(page.getByText('Đã chốt trước', { exact: true })).toBeVisible()
      await expect(page.getByRole('link', { name: /Xem kết quả/ })).toBeVisible()
      await expect(page.getByRole('button', { name: prior.filename })).toHaveCount(0)
      await page.getByRole('button', { name: 'Thao tác khác' }).click()
      await page.getByRole('button', { name: 'Mở vòng chọn mới' }).click()
      await expect(page.getByRole('button', { name: 'Chốt 1 ảnh' })).toBeVisible()
      await expect(page.getByRole('button', { name: 'Bộ chốt trước 1' })).toBeVisible()
      await page.getByRole('button', { name: `Chốt ${prior.filename}` }).click()
      await page.getByRole('button', { name: /Tất cả/ }).click()
      await page.getByRole('button', { name: `Chốt ${replacement.filename}` }).click()
      await page.getByRole('button', { name: 'Chốt 1 ảnh' }).click()
      await page.getByRole('dialog').getByRole('button', { name: 'Chốt 1 ảnh' }).click()
      await expect.poll(() => finalizeBody).toEqual({ include: [replacement.id], exclude: [prior.id], expectedCount: 1 })
    })

    test('shows a skeleton, then the photo gallery with filters, layouts and finalize adjustments', async ({ page }) => {
      let release: () => void = () => {}
      const gate = new Promise<void>(resolve => { release = resolve })
      let finalizeBody: unknown
      await page.route('https://drive.google.com/thumbnail**', route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg }))
      await page.route(`**/api/studio/${studioId}/albums/${albumId}`, async route => {
        await gate
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
          id: albumId, title: 'Mochi', status: 'PUBLISHED', expiresAt: '2030-01-01T00:00:00Z', canFinalize: true, hasResults: false,
          settings: { limitKind: 'maximum', limitMin: null, limitMax: 20 }, photoCount: photos.length, selectedCount: 4,
        }) })
      })
      await page.route(`**/api/studio/${studioId}/albums/${albumId}/photos?*`, route => {
        const onlySelected = new URL(route.request().url()).searchParams.get('filter') === 'selected'
        const items = onlySelected ? photos.filter(photo => photo.selected) : photos
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items, nextCursor: null, total: photos.length, selectedCount: 4 }) })
      })
      await page.route(`**/api/studio/${studioId}/albums/${albumId}/finalize`, route => {
        finalizeBody = route.request().postDataJSON()
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ versionNumber: 1, count: 4 }) })
      })
      await page.goto(`/studio/albums/${albumId}?studio=${studioId}`)
      await expect(page.getByRole('status', { name: 'Đang tải album' })).toBeVisible()
      await page.screenshot({ path: `test-results/workspace-${name}-loading.png` })
      release()
      await expect(page.getByRole('heading', { name: 'Mochi' })).toBeVisible()
      await expect(page.getByRole('button', { name: 'Chốt 4 ảnh' })).toBeVisible()
      // The page opens on the client's picks; an extra photo is added from all of them.
      await page.getByRole('button', { name: 'Tất cả 12' }).click()
      await page.getByRole('button', { name: 'Chốt DSC04302.jpg' }).click()
      await expect(page.getByRole('button', { name: 'Chốt DSC04302.jpg' })).toHaveAttribute('aria-pressed', 'true')
      await page.getByRole('button', { name: 'Chốt DSC04300.jpg' }).click()
      await expect(page.getByRole('button', { name: 'Chốt 4 ảnh' })).toBeVisible()
      await page.screenshot({ path: `test-results/workspace-${name}.png` })
      for (const layout of ['Lưới', 'So le', 'Danh sách']) {
        await page.getByRole('button', { name: layout, exact: true }).click()
        await page.screenshot({ path: `test-results/workspace-${name}-${layout === 'Lưới' ? 'grid' : layout === 'So le' ? 'masonry' : 'list'}.png` })
      }
      await page.getByRole('button', { name: 'Khách đã chọn 4' }).click()
      await expect(page.getByRole('list', { name: 'Ảnh trong album' }).getByRole('listitem')).toHaveCount(4)
      await page.getByRole('button', { name: 'Chốt 4 ảnh' }).click()
      await page.getByRole('dialog').getByRole('button', { name: 'Chốt 4 ảnh' }).click()
      await expect.poll(() => finalizeBody).toEqual({ include: [photos[2]!.id], exclude: [photos[0]!.id], expectedCount: 4 })
    })
  })
}

for (const width of [320, 1244]) {
  test(`finalized workspace stays usable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await page.route('https://drive.google.com/thumbnail**', route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg }))
    await page.route(`**/api/studio/${studioId}/albums/${albumId}`, route => route.fulfill({
      status: 200, contentType: 'application/json', body: JSON.stringify({
        id: albumId, title: 'Album chụp ảnh rất dài để kiểm tra giao diện trên màn hình hẹp', status: 'FINALIZED',
        expiresAt: '2030-01-01T00:00:00Z', canFinalize: true, hasResults: true, previousCount: 4,
        settings: { limitKind: 'maximum', limitMin: null, limitMax: 20 }, photoCount: photos.length, selectedCount: 4,
      }),
    }))
    await page.route(`**/api/studio/${studioId}/albums/${albumId}/photos?*`, route => route.fulfill({
      status: 200, contentType: 'application/json', body: JSON.stringify({ items: photos.map(photo => ({ ...photo, previouslyFinalized: photo.selected })), nextCursor: null, total: photos.length, selectedCount: 4 }),
    }))
    await page.goto(`/studio/albums/${albumId}?studio=${studioId}`)
    await expect(page.getByRole('heading', { name: /Album chụp ảnh rất dài/ })).toBeVisible()
    await expect(page.getByRole('complementary')).toContainText('4 trên 20 ảnh đã chọn')
    await expect(page.getByRole('link', { name: /Xem kết quả/ })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    // Occasional actions live in one menu at every width; Escape returns focus to its trigger.
    const more = page.getByRole('button', { name: 'Thao tác khác' })
    await more.click()
    await expect(page.getByRole('button', { name: 'Mở vòng chọn mới' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(more).toBeFocused()
    await expect(page.getByRole('button', { name: 'Mở vòng chọn mới' })).toBeHidden()
    await more.click()
    await page.mouse.click(2, 100)
    await expect(page.getByRole('button', { name: 'Mở vòng chọn mới' })).toBeHidden()
    await page.screenshot({ path: `test-results/workspace-finalized-${width}.png` })
  })
}

test('mobile finalized actions keep sharing next to the results link', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const customerToken = 'a'.repeat(43)
  let shareRequests = 0
  await page.route('**/api/studio', route => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify({ studios: [{ id: studioId, name: 'Studio Mẫu', role: 'owner' }] }),
  }))
  await page.route(`**/api/studio/${studioId}/albums/${albumId}/share`, route => {
    shareRequests++
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ customerToken }) })
  })
  await page.route(`**/api/studio/${studioId}/albums/${albumId}`, route => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify({
      id: albumId, title: 'Album đã chốt', status: 'FINALIZED', expiresAt: '2030-01-01T00:00:00Z', canFinalize: true,
      hasResults: true, previousCount: 4, settings: { limitKind: 'maximum', limitMin: null, limitMax: 20 }, photoCount: 12, selectedCount: 4,
    }),
  }))
  await page.route(`**/api/studio/${studioId}/albums/${albumId}/photos?*`, route => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify({ items: [], nextCursor: null, total: 12, selectedCount: 4 }),
  }))
  await page.goto(`/studio/albums/${albumId}?studio=${studioId}`)
  await expect(page.getByRole('button', { name: 'Sao chép link khách' })).toBeVisible()
  await page.getByRole('button', { name: 'Sao chép link khách' }).click()
  await page.getByRole('button', { name: 'Link và mã QR' }).click()
  const dialog = page.getByRole('dialog', { name: 'Chia sẻ Album đã chốt' })
  await expect(dialog.getByRole('link', { name: /album\/.*token=/ })).toHaveAttribute('href', `http://127.0.0.1:43627/album/${albumId}?token=${customerToken}`)
  expect(shareRequests).toBe(1)
  await dialog.getByRole('button', { name: 'Đóng' }).click()
  await page.setViewportSize({ width: 1244, height: 844 })
  await expect(page.getByRole('button', { name: 'Link và mã QR' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1244)
})

for (const scenario of [
  { name: 'read-only', status: 'FINALIZED', expiresAt: '2030-01-01T00:00:00Z', role: 'retoucher' },
  { name: 'expired', status: 'FINALIZED', expiresAt: '2020-01-01T00:00:00Z', role: 'owner' },
  { name: 'historical', status: 'DELIVERED', expiresAt: '2030-01-01T00:00:00Z', role: 'retoucher' },
]) {
  test(`${scenario.name} album still opens results without unavailable actions`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.route('**/api/studio', route => route.fulfill({
      status: 200, contentType: 'application/json', body: JSON.stringify({ studios: [{ id: studioId, name: 'Studio Mẫu', role: scenario.role }] }),
    }))
    await page.route(`**/api/studio/${studioId}/albums/${albumId}`, route => route.fulfill({
      status: 200, contentType: 'application/json', body: JSON.stringify({
        id: albumId, title: 'Album lịch sử', status: scenario.status, expiresAt: scenario.expiresAt,
        canFinalize: false, hasResults: true, previousCount: 4,
        settings: { limitKind: 'maximum', limitMin: null, limitMax: 20 }, photoCount: 12, selectedCount: 4,
      }),
    }))
    await page.route(`**/api/studio/${studioId}/albums/${albumId}/photos?*`, route => route.fulfill({
      status: 200, contentType: 'application/json', body: JSON.stringify({ items: [], nextCursor: null, total: 12, selectedCount: 4 }),
    }))
    await page.goto(`/studio/albums/${albumId}?studio=${studioId}`)
    await expect(page.getByRole('link', { name: 'Xem kết quả' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Mở vòng chọn mới', includeHidden: true })).toHaveCount(0)
    // Only the owner of an expired album gets management actions (archive, delete).
    await expect(page.getByRole('button', { name: 'Thao tác khác' })).toHaveCount(scenario.name === 'expired' ? 1 : 0)
  })
}

async function openPublished(page: Page, over: { limit?: Record<string, unknown>; finalize?: () => { status: number; body: unknown }; guest?: boolean } = {}) {
  const state = { finalized: [] as unknown[], loads: 0, changed: false, expired: false, version: 7, picks: null as Set<string> | null }
  const picked = () => photos.map(photo => ({ ...photo, selected: state.picks ? state.picks.has(photo.id) : photo.selected }))
  const root = over.guest ? `/api/guest/albums/${albumId}` : `/api/studio/${studioId}/albums/${albumId}`
  await page.route('https://drive.google.com/thumbnail**', route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg }))
  await page.route(`**${root}`, route => {
    state.loads++
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      id: albumId, title: 'Mochi', status: 'PUBLISHED', expiresAt: state.expired ? '2020-01-01T00:00:00Z' : '2030-01-01T00:00:00Z', canFinalize: !state.expired, hasResults: false, previousCount: 0,
      settings: over.limit ?? { limitKind: 'maximum', limitMin: null, limitMax: 20 }, photoCount: photos.length, selectedCount: state.expired ? 0 : state.picks?.size ?? (state.changed ? 5 : 4), noteCount: 0, selectionVersion: state.version,
    }) })
  })
  await page.route(`**${root}/photos?*`, route => {
    const params = new URL(route.request().url()).searchParams
    const matching = params.get('filter') === 'selected' ? picked().filter(photo => photo.selected) : picked()
    // The largest page is what reading every pick asks for; answer it in pieces so the cursor is followed.
    const size = params.get('limit') === '200' ? 2 : matching.length
    const start = Number(params.get('cursor') ?? 0)
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: matching.slice(start, start + size), nextCursor: start + size < matching.length ? String(start + size) : null, total: photos.length, selectedCount: state.picks?.size ?? 4 }) })
  })
  await page.route(`**${root}/finalize`, route => {
    state.finalized.push(route.request().postDataJSON())
    const answer = over.finalize?.() ?? { status: 200, body: { versionNumber: 1, count: 4, cycle: 1 } }
    return route.fulfill({ status: answer.status, contentType: 'application/json', body: JSON.stringify(answer.body) })
  })
  await page.goto(over.guest ? `/guest/albums/${albumId}` : `/studio/albums/${albumId}?studio=${studioId}`)
  return state
}

test.describe('confirming before finalizing', () => {
  const trigger = (page: Page) => page.getByRole('button', { name: 'Chốt 4 ảnh' })
  const dialog = (page: Page) => page.getByRole('dialog', { name: 'Chốt album “Mochi”?' })

  test('the button opens a dialog and sends nothing; Cancel and Escape send nothing', async ({ page }) => {
    const state = await openPublished(page)
    await trigger(page).click()
    await expect(dialog(page)).toContainText('Đã chọn 4 ảnh, giới hạn 20')
    await expect(dialog(page)).toContainText('Sau khi chốt, khách không đổi được lựa chọn, trừ khi bạn mở vòng chọn mới.')
    await expect(dialog(page).locator('img')).toHaveCount(4)
    await dialog(page).getByRole('button', { name: 'Hủy' }).click()
    await expect(dialog(page)).toBeHidden()
    await expect(trigger(page)).toBeFocused()
    await trigger(page).click()
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toBeHidden()
    await expect(trigger(page)).toBeFocused()
    expect(state.finalized).toEqual([])
  })

  test('shows six photos and counts the rest', async ({ page }) => {
    await openPublished(page)
    await page.getByRole('button', { name: `Tất cả ${photos.length}` }).click()
    for (const photo of photos.filter(photo => !photo.selected).slice(0, 4)) await page.getByRole('button', { name: `Chốt ${photo.filename}` }).click()
    await page.getByRole('button', { name: 'Chốt 8 ảnh' }).click()
    await expect(dialog(page).locator('img')).toHaveCount(6)
    await expect(dialog(page)).toContainText('+2')
  })

  test('confirming sends the count once and cannot be closed while busy', async ({ page }) => {
    const state = await openPublished(page)
    let release = () => {}
    const held = new Promise<void>(resolve => { release = resolve })
    await page.route(`**/api/studio/${studioId}/albums/${albumId}/finalize`, async route => { await held; await route.fallback() })
    await trigger(page).click()
    const confirm = dialog(page).getByRole('button', { name: /^(Chốt 4 ảnh|Đang chốt…)$/ })
    await confirm.evaluate(button => { (button as HTMLButtonElement).click(); (button as HTMLButtonElement).click() })
    await expect(confirm).toBeDisabled()
    await expect(dialog(page).getByRole('button', { name: 'Hủy' })).toBeDisabled()
    await expect(dialog(page).getByRole('button', { name: 'Đóng' })).toBeDisabled()
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await page.mouse.click(5, 5)
    await expect(dialog(page)).toBeVisible()
    release()
    await expect(page.getByText('Đã chốt phiên bản 1.')).toBeVisible()
    await expect(dialog(page)).toBeHidden()
    expect(state.finalized).toEqual([{ include: [], exclude: [], expectedCount: 4, expectedVersion: 7 }])
  })

  test('when the client changed the picks, closes, reloads and says why', async ({ page }) => {
    const state = await openPublished(page, { finalize: () => { state.changed = true; return { status: 409, body: { data: { code: 'selection.changed' } } } } })
    await trigger(page).click()
    await dialog(page).getByRole('button', { name: 'Chốt 4 ảnh' }).click()
    await expect(page.getByRole('alert')).toHaveText('Khách vừa đổi ảnh đã chọn nên chưa chốt. Hãy xem lại rồi chốt.')
    await expect(dialog(page)).toBeHidden()
    await expect(page.getByRole('button', { name: 'Chốt 5 ảnh' })).toBeVisible()
    expect(state.loads).toBe(2)
  })

  test('keeps the studio’s own adjustments across that reload, matched against the new picks', async ({ page }) => {
    const id = (index: number) => photos[index]!.id
    let refused = false
    const state = await openPublished(page, { finalize: () => {
      if (refused) return { status: 200, body: { versionNumber: 1, count: 5, cycle: 1 } }
      refused = true
      // The client picks 1 and 4 themselves, and drops 3.
      state.picks = new Set([0, 1, 4, 6, 9].map(id))
      state.version = 9
      return { status: 409, body: { data: { code: 'selection.changed' } } }
    } })
    await page.getByRole('button', { name: `Tất cả ${photos.length}` }).click()
    for (const index of [0, 3, 1, 2]) await page.getByRole('button', { name: `Chốt ${photos[index]!.filename}` }).click()
    await trigger(page).click()
    await dialog(page).getByRole('button', { name: 'Chốt 4 ảnh' }).click()
    await expect(page.getByRole('alert')).toBeVisible()
    await expect(dialog(page)).toBeHidden()
    // 5 picks, still without 0 and still with 2.
    await page.getByRole('button', { name: 'Chốt 5 ảnh' }).click()
    await dialog(page).getByRole('button', { name: 'Chốt 5 ảnh' }).click()
    await expect.poll(() => state.finalized.length).toBe(2)
    expect(state.finalized[1]).toEqual({ include: [id(2)], exclude: [id(0)], expectedCount: 5, expectedVersion: 9 })
  })

  test('names the broken limit and cannot be confirmed', async ({ page }) => {
    const state = await openPublished(page, { limit: { limitKind: 'exact', limitMin: null, limitMax: 10 } })
    await trigger(page).click()
    await expect(dialog(page)).toContainText('Đã chọn 4 ảnh, giới hạn đúng 10 ảnh')
    await expect(dialog(page)).toContainText('Chưa chốt được: album yêu cầu đúng 10 ảnh.')
    await expect(dialog(page).getByRole('button', { name: 'Chốt 4 ảnh' })).toBeDisabled()
    expect(state.finalized).toEqual([])
  })

  test('a guest album that expired while open falls back to all its photos', async ({ page }) => {
    const state = await openPublished(page, { guest: true, finalize: () => { state.expired = true; return { status: 409, body: { data: { code: 'selection.changed' } } } } })
    await trigger(page).click()
    await dialog(page).getByRole('button', { name: 'Chốt 4 ảnh' }).click()
    await expect(page.getByRole('navigation', { name: 'Lọc ảnh' }).getByRole('button')).toHaveText(['Tất cả'])
    await expect(page.getByRole('button', { name: 'Tất cả' })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('list', { name: 'Ảnh trong album' }).getByRole('listitem').first()).toBeVisible()
  })
})
