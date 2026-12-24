import { expect, test, type Page, type Route } from '@playwright/test'

const studioId = '22222222-2222-4222-8222-222222222222'
const albumId = '44444444-4444-4444-8444-444444444444'
const versionId = '33333333-3333-4333-8333-333333333333'
const json = (route: Route, body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000"><rect width="800" height="1000" fill="#b9c4b0"/></svg>'
const notes = ['Please brighten the faces', 'Crop closer']
const items = Array.from({ length: 8 }, (_, index) => ({
  photoId: `p${index}`, filename: `DSC_04${index}0_a-rather-long-file-name-from-the-camera.JPG`, sourceFileId: `f${index}`, width: 800, height: 1000,
  notes: index < 2 ? [{ text: notes[index]! }] : [],
}))

const languages = [
  {
    browser: 'en-US', finalize: 'Finalize 45 photos', dialog: 'Finalize “Mai & Quang”?', summary: '45 photos selected, limit 50', warning: 'Your client can’t change the selection after this, unless you reopen the album.', cancel: 'Cancel',
    heading: '8 final photos', version: ', version 2. This list stays the same unless you reopen the album.', find: 'Find original files', copy: 'Copy file names', export: 'Export', tabs: ['To retouch 2', 'No notes 6', 'All 8'], search: 'Search file names', coverage: 'Copy and export include all 8 photos.',
  },
  {
    browser: 'vi-VN', finalize: 'Chốt 45 ảnh', dialog: 'Chốt album “Mai & Quang”?', summary: 'Đã chọn 45 ảnh, giới hạn 50', warning: 'Sau khi chốt, khách không đổi được lựa chọn, trừ khi bạn mở vòng chọn mới.', cancel: 'Hủy',
    heading: '8 ảnh đã chốt', version: ', phiên bản 2. Danh sách này giữ nguyên trừ khi bạn mở vòng chọn mới.', find: 'Lọc ảnh gốc', copy: 'Copy tên file', export: 'Xuất danh sách / ghi chú', tabs: ['Cần chỉnh 2', 'Không ghi chú 6', 'Tất cả 8'], search: 'Tìm tên file', coverage: 'Copy và xuất áp dụng cho toàn bộ 8 ảnh.',
  },
  {
    browser: 'ja-JP', finalize: '45枚を確定', dialog: '「Mai & Quang」を確定しますか？', summary: '45枚を選択済み、上限50枚', warning: '確定すると、アルバムを再開しない限り、お客様は選択を変更できません。', cancel: 'キャンセル',
    heading: '確定した写真 8枚', version: '（バージョン2）。アルバムを再開しない限り、この一覧は変わりません。', find: '元のファイルを探す', copy: 'ファイル名をコピー', export: '書き出し', tabs: ['要補正 2', 'メモなし 6', 'すべて 8'], search: 'ファイル名を検索', coverage: 'コピーと書き出しは、8枚すべてが対象です。',
  },
]

const hydrated = (page: Page) => page.waitForFunction(() =>
  (document.querySelector('#__nuxt') as (Element & { __vue_app__?: { $nuxt: { isHydrating: boolean } } }) | null)?.__vue_app__?.$nuxt.isHydrating === false)

/** No raw key, no Vietnamese outside Vietnamese, and no sideways scroll at any width. */
async function reads(page: Page, browser: string) {
  const text = await page.evaluate(() => [
    document.title, document.body.innerText,
    ...[...document.body.querySelectorAll('[aria-label], [placeholder], [title]')].flatMap(element => ['aria-label', 'placeholder', 'title'].map(name => element.getAttribute(name) ?? '')),
  ].join('\n'))
  expect(text).not.toMatch(/\b(results|studio|common|errors)\.[a-zA-Z]/)
  // The language menu names each language in itself, and the footer names the company as registered.
  if (browser !== 'vi-VN') expect(text.replaceAll('Tiếng Việt', '')).not.toMatch(/[ăđơư\u1EA0-\u1EF9]/iu)
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), { message: `${width}px` }).toBeLessThanOrEqual(0)
  }
}

for (const language of languages) {
  test.describe(`finalizing and results in ${language.browser}`, () => {
    test.use({ locale: language.browser })

    test.beforeEach(async ({ page }) => {
      await page.route(url => url.pathname.startsWith('/api/'), route => {
        const path = new URL(route.request().url()).pathname
        if (path === '/api/auth/get-session') return json(route, { user: { id: 'u', name: 'Owner', email: 'owner@example.com', emailVerified: true }, session: { id: 's', userId: 'u' } })
        if (path === '/api/studio') return json(route, { studios: [{ id: studioId, name: 'Zed', role: 'owner' }] })
        if (path.endsWith('/results')) {
          const filter = new URL(route.request().url()).searchParams.get('notesFilter')
          return json(route, { title: 'Mai & Quang', selectionVersionId: versionId, versionNumber: 2, finalizedAt: '2026-10-17T03:30:00Z', total: 8, notesCount: 2, nextCursor: null, items: items.filter(item => filter === 'all' || (filter === 'with') === !!item.notes.length) })
        }
        if (path.endsWith('/photos')) return json(route, { items: Array.from({ length: 8 }, (_, index) => ({ id: `p${index}`, sourceFileId: `f${index}`, filename: `${index}.jpg`, width: 800, height: 1000, sortOrder: index, selected: true, previouslyFinalized: false })), nextCursor: null, total: 60, selectedCount: 45 })
        if (path.endsWith(`/albums/${albumId}`)) return json(route, {
          id: albumId, title: 'Mai & Quang', status: 'PUBLISHED', currentCycle: 1, expiresAt: '2030-01-01T00:00:00Z', canFinalize: true, hasResults: false, previousCount: 0,
          settings: { limitKind: 'maximum', limitMin: null, limitMax: 50 }, photoCount: 60, selectedCount: 45, noteCount: 0,
        })
        return json(route, { isAdmin: false })
      })
      await page.route('https://drive.google.com/thumbnail**', route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg }))
    })

    test('asks before finalizing', async ({ page }) => {
      await page.goto(`/studio/albums/${albumId}?studio=${studioId}`)
      await hydrated(page)
      await page.getByRole('button', { name: language.finalize }).click()
      const dialog = page.getByRole('dialog', { name: language.dialog })
      await expect(dialog).toContainText(language.summary)
      await expect(dialog).toContainText(language.warning)
      await expect(dialog.getByRole('button', { name: language.cancel })).toBeVisible()
      await expect(dialog.getByRole('button', { name: language.finalize })).toBeEnabled()
      await reads(page, language.browser)
    })

    test('shows the results', async ({ page }) => {
      await page.goto(`/studio/albums/${albumId}/results?studio=${studioId}`)
      await hydrated(page)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(language.heading)
      await expect(page.getByRole('main')).toContainText(language.version)
      await expect(page.getByRole('link', { name: language.find })).toBeVisible()
      await expect(page.getByRole('button', { name: language.copy })).toBeVisible()
      await expect(page.getByRole('button', { name: language.export })).toBeVisible()
      await expect(page.getByRole('button', { name: language.tabs[0]!, exact: true }).locator('xpath=ancestor::nav').getByRole('button')).toHaveText(language.tabs)
      await expect(page.getByRole('searchbox', { name: language.search })).toBeVisible()
      await expect(page.getByText(language.coverage)).toBeVisible()
      await expect(page.getByText(notes[0]!)).toBeVisible()
      await reads(page, language.browser)
    })
  })
}
