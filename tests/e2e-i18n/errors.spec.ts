import { readFileSync } from 'node:fs'
import { expect, test, type Page, type Route } from '@playwright/test'

const albumId = '11111111-1111-4111-8111-111111111111'
const studioId = '22222222-2222-4222-8222-222222222222'
const photoId = '33333333-3333-4333-8333-333333333333'

type Language = 'en' | 'vi' | 'ja'
type Errors = { code: Record<string, Record<string, string>>; action: Record<string, string>; auth: Record<string, string> }
const dictionary = (language: Language) => JSON.parse(readFileSync(`i18n/locales/${language}/errors.json`, 'utf8')) as Errors
const languages: Array<{ language: Language; browser: string; create: string }> = [
  { language: 'en', browser: 'en-US', create: '/create' },
  { language: 'vi', browser: 'vi-VN', create: '/vi/create' },
  { language: 'ja', browser: 'ja-JP', create: '/ja/create' },
]

const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
const failure = (route: Route, status: number, code: string) => json(route, { statusCode: status, statusMessage: 'Thông báo từ máy chủ', data: { code } }, status)
const api = (page: Page, handle: (path: string, route: Route) => unknown) =>
  page.route(url => url.pathname.startsWith('/api/'), route => handle(new URL(route.request().url()).pathname, route))
const hydrated = (page: Page) => page.waitForFunction(() =>
  (document.querySelector('#__nuxt') as (Element & { __vue_app__?: { $nuxt: { isHydrating: boolean } } }) | null)?.__vue_app__?.$nuxt.isHydrating === false)

async function expectNoRawText(page: Page) {
  const text = await page.locator('body').innerText()
  for (const raw of ['/api/', '[GET]', '[POST]', 'Thông báo từ máy chủ', 'errors.']) expect(text).not.toContain(raw)
}

for (const { language, browser, create } of languages) {
  test.describe(`errors in ${language}`, () => {
    test.use({ locale: browser })
    const errors = dictionary(language)

    test('quick create names what is wrong with the folder', async ({ page }) => {
      await api(page, (path, route) => path === '/api/guest/albums' ? failure(route, 422, 'drive.noAccess') : json(route, null))
      await page.goto(create)
      await hydrated(page)
      await page.locator('input[name="album-title"]').fill('Mai & Quang')
      await page.locator('input[type="url"]').fill('https://drive.google.com/drive/folders/abc')
      await page.locator('form button[type="submit"]').click()
      await expect(page.getByRole('alert')).toHaveText(errors.code.drive!.noAccess!)
      await expectNoRawText(page)
    })

    test('the customer album hides a failed request', async ({ page }) => {
      await api(page, (path, route) => path.endsWith('/access') ? route.abort() : json(route, null))
      await page.goto(`/album/${albumId}`)
      await expect(page.getByText(errors.action.loadAlbum!, { exact: true })).toBeVisible()
      await expectNoRawText(page)
    })

    test('the studio survives a platform error page', async ({ page }) => {
      await api(page, (path, route) => {
        if (path === '/api/auth/get-session') return json(route, { user: { id: 'u', name: 'Studio', email: 'o@example.com', emailVerified: true }, session: { id: 's', userId: 'u' } })
        if (path === '/api/studio') return json(route, { studios: [{ id: studioId, name: 'Studio', role: 'owner' }] })
        if (path === `/api/studio/${studioId}/albums`) return route.fulfill({ status: 500, contentType: 'text/html', body: '<h1>Internal Server Error</h1>' })
        return json(route, null)
      })
      await page.goto('/studio')
      await expect(page.getByRole('alert')).toContainText(errors.action.loadAlbums!)
      await expectNoRawText(page)
    })

    test('the filter page reads the code of a useFetch error', async ({ page }) => {
      await api(page, (path, route) => path.endsWith('/filter-manifest') ? failure(route, 404, 'selection.notFinalized') : json(route, null))
      await page.goto(`/studio/albums/${albumId}/filter?studio=${studioId}&version=${photoId}`)
      await expect(page.getByRole('alert')).toHaveText(errors.code.selection!.notFinalized!)
      await expectNoRawText(page)
    })

    test('an original read with fetch gets the same sentence', async ({ page }) => {
      await page.route('https://drive.google.com/thumbnail**', route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="10" />' }))
      await api(page, (path, route) => {
        if (path.endsWith('/access')) return json(route, { album: {
          id: albumId, title: 'Album', status: 'FINALIZED', currentCycle: 1, expiresAt: '2030-01-01T00:00:00Z', joined: true, canJoin: false,
          settings: { limitKind: 'unlimited', limitMin: null, limitMax: null },
          download: { canSingle: true, canSelected: false, canAll: false, reason: null, selectedSource: 'snapshot', selectedCount: 0 },
        } })
        if (path.endsWith('/photos')) return json(route, { items: [{ id: photoId, sourceFileId: 'drive', filename: 'A.jpg', width: 800, height: 1000, status: 'READY', sortOrder: 0, selected: false }], nextCursor: null, total: 1, selectedCount: 0 })
        if (path.endsWith('/download')) return failure(route, 503, 'drive.busy')
        return json(route, null)
      })
      await page.goto(`/album/${albumId}`)
      await page.getByRole('button', { name: 'Mở ảnh A.jpg' }).click()
      await page.getByRole('button', { name: 'Tải ảnh gốc A.jpg' }).click()
      await expect(page.getByRole('status').filter({ hasText: errors.code.drive!.busy! })).toBeVisible()
    })
  })
}

test.describe('an error already on screen', () => {
  test.use({ locale: 'en-US' })

  test('follows the footer language switch', async ({ page }) => {
    await api(page, (path, route) => path === '/api/auth/sign-in/email'
      ? json(route, { code: 'INVALID_EMAIL_OR_PASSWORD', message: 'Invalid email or password' }, 401)
      : json(route, null))
    await page.goto('/studio')
    await hydrated(page)
    await page.locator('input[name="email"]').fill('owner@example.com')
    await page.locator('input[name="password"]').fill('wrong-password')
    await page.locator('form button[type="submit"]').click()
    await expect(page.getByRole('status').filter({ hasText: dictionary('en').auth.invalidCredentials! })).toBeVisible()

    await page.getByRole('contentinfo').getByRole('combobox', { name: 'Language' }).click()
    await page.getByRole('option', { name: '日本語' }).click()
    await expect(page.getByRole('status').filter({ hasText: dictionary('ja').auth.invalidCredentials! })).toBeVisible()
  })
})
