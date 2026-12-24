import { expect, test, type Page, type Route } from '@playwright/test'

const studioId = '22222222-2222-4222-8222-222222222222'
const inDays = (days: number) => new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString()
const json = (route: Route, body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })

const base = { selectedCount: 0, selectionLimit: null, limitKind: 'unlimited', limitMin: null, noteCount: 0, previewPhotos: [], latestVersionNumber: null, archivedAt: null, photoCount: 20 }
const albums = [
  { ...base, id: 'a1', title: 'Mai', status: 'PUBLISHED', expiresAt: inDays(2), selectedCount: 45, selectionLimit: 50, limitKind: 'maximum', noteCount: 1 },
  { ...base, id: 'a2', title: 'Bin', status: 'PUBLISHED', expiresAt: inDays(16), selectedCount: 4, selectionLimit: 20, limitKind: 'maximum' },
  { ...base, id: 'a3', title: 'Lan', status: 'DRAFT', expiresAt: inDays(30) },
  { ...base, id: 'a4', title: 'Vy', status: 'FINALIZED', expiresAt: inDays(20) },
]

const languages = [
  { browser: 'en-US', headline: '1 album is ready to finalize', tabs: ['Overview', 'Ready to finalize 1', 'Expiring soon 1', 'All albums 4'], finalize: 'Finalize 45 photos', remind: 'Remind', copy: 'Copy client link', note: '1 note', nav: 'Members', row: 'Publish' },
  { browser: 'vi-VN', headline: '1 album sẵn sàng để chốt', tabs: ['Tổng quan', 'Sẵn sàng chốt 1', 'Sắp hết hạn 1', 'Tất cả album 4'], finalize: 'Chốt 45 ảnh', remind: 'Nhắc khách', copy: 'Sao chép link khách', note: '1 ghi chú', nav: 'Thành viên', row: 'Xuất bản' },
  { browser: 'ja-JP', headline: '確定できるアルバムが1件あります', tabs: ['概要', '確定できる 1', '期限間近 1', 'すべてのアルバム 4'], finalize: '45枚を確定', remind: 'リマインド', copy: 'お客様用リンクをコピー', note: 'メモ1件', nav: 'メンバー', row: '公開する' },
]

const hydrated = (page: Page) => page.waitForFunction(() =>
  (document.querySelector('#__nuxt') as (Element & { __vue_app__?: { $nuxt: { isHydrating: boolean } } }) | null)?.__vue_app__?.$nuxt.isHydrating === false)

for (const language of languages) {
  test.describe(`studio overview in ${language.browser}`, () => {
    test.use({ locale: language.browser })

    test('speaks one language', async ({ page }) => {
      await page.route(url => url.pathname.startsWith('/api/'), route => {
        const path = new URL(route.request().url()).pathname
        if (path === '/api/auth/get-session') return json(route, { user: { id: 'u', name: 'Owner', email: 'owner@example.com', emailVerified: true }, session: { id: 's', userId: 'u' } })
        if (path === '/api/studio') return json(route, { studios: [{ id: studioId, name: 'Zed', role: 'owner' }] })
        if (path.endsWith('/albums')) return json(route, { albums })
        return json(route, { isAdmin: false })
      })
      await page.goto('/studio')
      await hydrated(page)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(language.headline)
      await expect(page.getByRole('button', { name: language.tabs[0]!, exact: true }).locator('xpath=ancestor::nav').getByRole('button')).toHaveText(language.tabs)
      await expect(page.getByRole('link', { name: language.finalize })).toBeVisible()
      await expect(page.getByRole('button', { name: language.remind })).toBeVisible()
      await expect(page.getByRole('button', { name: language.copy }).first()).toBeVisible()
      await expect(page.getByRole('button', { name: language.row, exact: true })).toBeVisible()
      await expect(page.getByText(language.note)).toBeVisible()
      await expect(page.getByRole('link', { name: language.nav })).toBeVisible()
      if (language.browser !== 'vi-VN') {
        const text = await page.locator('header, main').allInnerTexts()
        expect(text.join(' ')).not.toMatch(/[ăđơư\u1EA0-\u1EF9]/iu)
      }

      for (const width of [320, 390, 1440]) {
        await page.setViewportSize({ width, height: 800 })
        expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${width}px`).toBeLessThanOrEqual(0)
      }
    })
  })
}
