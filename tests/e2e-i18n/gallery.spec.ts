import { expect, test, type Page, type Route } from '@playwright/test'

const albumId = '11111111-1111-4111-8111-111111111111'
const photoId = '22222222-2222-4222-8222-222222222222'
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000" />'
const lineIos = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.0.0'
const vietnamese = /[àáâãèéêìíòóôõùúýăđĩũơư\u1EA0-\u1EF9]/iu

const languages = [
  { language: 'en', browser: 'en-US', select: 'Select A.jpg', picked: '1 photo selected', open: 'Open photo A.jpg', chosen: 'Selected', note: 'Retouching note', saved: 'Note saved', close: 'Close photo', download: 'Download', sheet: 'Download originals', prepare: 'Prepare 1 photo', part: 'Download part 1', line: 'Open in default browser' },
  { language: 'vi', browser: 'vi-VN', select: 'Chọn A.jpg', picked: '1 ảnh đã chọn', open: 'Mở ảnh A.jpg', chosen: 'Đã chọn', note: 'Ghi chú chỉnh sửa', saved: 'Đã lưu ghi chú', close: 'Đóng ảnh', download: 'Tải xuống', sheet: 'Tải ảnh gốc', prepare: 'Chuẩn bị tải 1 ảnh', part: 'Tải phần 1', line: 'Mở bằng trình duyệt mặc định' },
  { language: 'ja', browser: 'ja-JP', select: 'A.jpgを選ぶ', picked: '1枚選択中', open: '写真A.jpgを開く', chosen: '選択中', note: 'レタッチのメモ', saved: 'メモを保存しました', close: '写真を閉じる', download: 'ダウンロード', sheet: '元の写真をダウンロード', prepare: '1枚のダウンロードを準備', part: 'パート1をダウンロード', line: 'デフォルトのブラウザで開く' },
]

const json = (route: Route, body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })

// The download rights report one pick from the start, so the sheet does not depend on the 4 s poll.
async function mockAlbum(page: Page, limitReached = false) {
  let selected = false
  await page.route('https://drive.google.com/thumbnail**', route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg }))
  await page.route(url => url.pathname.startsWith('/api/'), route => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    if (path.endsWith('/access')) return json(route, { album: {
      id: albumId, title: 'Mai & Quang', status: 'PUBLISHED', currentCycle: 1, expiresAt: '2030-01-01T00:00:00Z', joined: true, canJoin: false,
      settings: { limitKind: 'maximum', limitMin: null, limitMax: 5 },
      download: { canSingle: true, canSelected: true, canAll: true, reason: null, selectedSource: 'live', selectedCount: 1 },
    } })
    if (path.endsWith('/photos')) return json(route, { items: [{ id: photoId, sourceFileId: 'drive', filename: 'A.jpg', width: 800, height: 1000, status: 'READY', sortOrder: 0, selected: false }], nextCursor: null, total: 1, selectedCount: 0 })
    if (path.endsWith('/selection')) return json(route, { version: 0, selectedPhotoIds: selected ? [photoId] : [] })
    if (path.includes('/selection/')) {
      if (limitReached) return json(route, { status: 'limit_reached', cycle: 1, changed: false, version: 0, selected: false, count: 5 })
      selected = true
      return json(route, { status: 'saved', cycle: 1, changed: true, version: 1, selected: true, count: 1 })
    }
    if (path.includes('/notes/')) return request.method() === 'GET'
      ? json(route, { body: '', version: 0 })
      : json(route, { status: 'saved', cycle: 1, changed: true, version: 1, body: 'Brighter' })
    if (path.endsWith('/download/plan')) return json(route, { kind: 'basket', cycle: 1, totalFiles: 1, totalBytes: 1572864, unavailable: [], parts: [{ index: 0, format: 'zip', filename: 'album-001.zip', count: 1, byteLength: 1572864, photoIds: [photoId], ticket: 'zip', fileTickets: [] }] })
    return json(route, null)
  })
}

/** Everything a customer can read or hear: text, accessible names, hints. */
async function expectTranslated(page: Page, language: string) {
  const text = await page.evaluate(() => [
    document.title,
    document.body.innerText,
    ...[...document.querySelectorAll('[aria-label], [title], [placeholder], [alt]')]
      .flatMap(element => ['aria-label', 'title', 'placeholder', 'alt'].map(name => element.getAttribute(name) ?? '')),
  ].join('\n'))
  expect(text).not.toContain('gallery.')
  if (language !== 'vi') expect(text.split('\n').filter(line => vietnamese.test(line))).toEqual([])
}

for (const copy of languages) {
  test.describe(`gallery in ${copy.language}`, () => {
    test.use({ locale: copy.browser })

    test('selecting, writing a note and preparing a download', async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem('zeno-gallery-layout', 'grid'))
      await mockAlbum(page)
      await page.goto(`/album/${albumId}`)
      await expect(page.locator('html')).toHaveAttribute('lang', copy.language)
      await page.getByRole('button', { name: copy.select, exact: true }).click()
      await expect(page.getByText(copy.picked)).toBeVisible()
      await expectTranslated(page, copy.language)

      await page.getByRole('button', { name: copy.open, exact: true }).click()
      const viewer = page.getByRole('dialog', { name: 'A.jpg' })
      await expect(viewer.getByRole('button', { name: copy.chosen, exact: true })).toHaveAttribute('aria-pressed', 'true')
      await page.getByLabel(copy.note).fill('Brighter')
      await expect(page.getByRole('status').filter({ hasText: copy.saved })).toBeVisible()
      await expectTranslated(page, copy.language)

      await page.getByRole('button', { name: copy.close, exact: true }).click()
      await page.getByRole('button', { name: copy.download, exact: true }).click()
      await expect(page.getByRole('dialog', { name: copy.sheet })).toBeVisible()
      await page.getByRole('button', { name: copy.prepare, exact: true }).click()
      await expect(page.getByRole('button', { name: copy.part, exact: true })).toBeVisible()
      await expectTranslated(page, copy.language)
    })

    test('a LINE user reads how to leave the app', async ({ page }) => {
      await page.addInitScript(agent => Object.defineProperty(navigator, 'userAgent', { configurable: true, get: () => agent }), lineIos)
      await mockAlbum(page)
      await page.goto(`/album/${albumId}`)
      await expect(page.locator('html')).toHaveAttribute('lang', copy.language)
      await expect(page.getByText(copy.line)).toBeVisible()
      await expect(page.getByText('LINE', { exact: false })).toBeVisible()
      await expectTranslated(page, copy.language)
    })
  })
}

test.describe('a message already on screen', () => {
  test.use({ locale: 'en-US' })

  test('follows the language switch', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('zeno-gallery-layout', 'grid'))
    await mockAlbum(page, true)
    await page.goto(`/album/${albumId}`)
    await page.getByRole('button', { name: 'Select A.jpg', exact: true }).click()
    await expect(page.getByRole('status').filter({ hasText: 'You’ve reached the limit of 5 photos' })).toBeVisible()
    await page.getByRole('banner').getByRole('combobox', { name: 'Language' }).click()
    await page.getByRole('option', { name: '日本語' }).click()
    await expect(page.getByRole('status').filter({ hasText: '上限の5枚に達しました' })).toBeVisible()
  })
})
