import { readFileSync } from 'node:fs'
import { expect, test, type Page, type Route } from '@playwright/test'

const albumId = '11111111-1111-4111-8111-111111111111'
const studioId = '22222222-2222-4222-8222-222222222222'
const photoId = '33333333-3333-4333-8333-333333333333'

type Language = 'en' | 'vi' | 'ja'
type Errors = { code: Record<string, Record<string, string>>; action: Record<string, string>; auth: Record<string, string> }
const dictionary = (language: Language) => JSON.parse(readFileSync(`i18n/locales/${language}/errors.json`, 'utf8')) as Errors
type Gallery = { photo: { open: string }; viewer: { downloadNamed: string }; island: { download: string }; download: { prepare: string; downloadPart: string } }
/** The customer album's buttons, named as the reader of that language sees them. */
function albumLabels(language: Language) {
  const gallery = JSON.parse(readFileSync(`i18n/locales/${language}/gallery.json`, 'utf8')) as Gallery
  return {
    open: gallery.photo.open.replace('{name}', 'A.jpg'),
    original: gallery.viewer.downloadNamed.replace('{name}', 'A.jpg'),
    download: gallery.island.download,
    // One photo: the singular form, where the language has one.
    prepare: gallery.download.prepare.split(' | ')[0]!.replace('{count}', '1'),
    part: gallery.download.downloadPart.replace('{part}', '1'),
  }
}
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

const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="10" />'
const customerAlbum = (download: object, status: string) => ({
  id: albumId, title: 'Album', status, currentCycle: 1, expiresAt: '2030-01-01T00:00:00Z', joined: true, canJoin: false,
  settings: { limitKind: 'unlimited', limitMin: null, limitMax: null },
  download: { canSingle: true, canSelected: false, canAll: false, reason: null, selectedSource: 'snapshot', selectedCount: 0, ...download },
})
const photoPage = (selected: boolean) => ({ items: [{ id: photoId, sourceFileId: 'drive', filename: 'A.jpg', width: 800, height: 1000, status: 'READY', sortOrder: 0, selected }], nextCursor: null, total: 1, selectedCount: selected ? 1 : 0 })

async function openFinalizedAlbum(page: Page, language: Language, original: (route: Route) => unknown) {
  await page.route('https://drive.google.com/thumbnail**', route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg }))
  await api(page, (path, route) => {
    if (path.endsWith('/access')) return json(route, { album: customerAlbum({}, 'FINALIZED') })
    if (path.endsWith('/photos')) return json(route, photoPage(false))
    if (path.endsWith('/download')) return original(route)
    return json(route, null)
  })
  await page.goto(`/album/${albumId}`)
  await page.getByRole('button', { name: albumLabels(language).open }).click()
}

for (const { language, browser, create } of languages) {
  test.describe(`errors in ${language}`, () => {
    test.use({ locale: browser })
    const errors = dictionary(language)
    const account = (JSON.parse(readFileSync(`i18n/locales/${language}/auth.json`, 'utf8')) as { account: Record<string, string> }).account
    const labels = albumLabels(language)

    test('quick create names what is wrong with the folder', async ({ page }) => {
      await api(page, (path, route) => path === '/api/guest/albums' ? failure(route, 422, 'drive.noAccess') : json(route, null))
      await page.goto(create)
      await hydrated(page)
      await page.locator('input[name="album-title"]').fill('Mai & Quang')
      await page.locator('input[type="url"]').fill('https://drive.google.com/drive/folders/abc')
      await page.locator('form button[type="submit"]').click()
      // The sharing steps follow the sentence inside the same alert.
      await expect(page.getByRole('alert').locator('p').first()).toHaveText(errors.code.drive!.noAccess!)
      await expectNoRawText(page)
    })

    test('the customer album hides a failed request', async ({ page }) => {
      await api(page, (path, route) => path.endsWith('/access') ? route.abort() : json(route, null))
      await page.goto(`/album/${albumId}`)
      await expect(page.getByText(errors.action.loadAlbum!, { exact: true })).toBeVisible()
      await expectNoRawText(page)
    })

    for (const redeem of ['refused', 'unreachable'] as const) {
      test(`the customer album says why redeeming the link failed: ${redeem}`, async ({ page }) => {
        await api(page, (path, route) => {
          if (!path.endsWith('/access')) return json(route, null)
          if (route.request().method() === 'GET') return json(route, { statusMessage: 'denied' }, 403)
          return redeem === 'refused' ? failure(route, 403, 'link.invalid') : route.abort()
        })
        await page.goto(`/album/${albumId}?token=${'a'.repeat(43)}`)
        const sentence = redeem === 'refused' ? errors.code.link!.invalid! : errors.action.loadAlbum!
        await expect(page.getByText(sentence, { exact: true })).toBeVisible()
        await expectNoRawText(page)
      })
    }

    test('a refused original says why', async ({ page }) => {
      await openFinalizedAlbum(page, language, route => failure(route, 403, 'download.changed'))
      await page.getByRole('button', { name: labels.original }).click()
      await expect(page.getByRole('status').filter({ hasText: errors.code.download!.changed! })).toBeVisible()
    })

    test('a refused ZIP part says why in the download sheet', async ({ page }) => {
      await page.addInitScript(() => { Object.defineProperty(window, 'showSaveFilePicker', { configurable: true, value: undefined }) })
      await page.route('https://drive.google.com/thumbnail**', route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg }))
      await api(page, (path, route) => {
        if (path.endsWith('/access')) return json(route, { album: customerAlbum({ canSelected: true, selectedCount: 1 }, 'PUBLISHED') })
        if (path.endsWith('/photos')) return json(route, photoPage(true))
        if (path.endsWith('/selection')) return json(route, { version: 0, selectedPhotoIds: [photoId] })
        if (path.endsWith('/download/plan')) return json(route, { kind: 'selected', cycle: 1, totalFiles: 1, totalBytes: 3, unavailable: [], parts: [{ index: 0, format: 'zip', filename: 'album-001.zip', count: 1, byteLength: 3, photoIds: [photoId], ticket: 'zip', fileTickets: [] }] })
        if (path.endsWith('/download/zip')) return failure(route, 403, 'download.changed')
        return json(route, null)
      })
      await page.goto(`/album/${albumId}`)
      await page.getByRole('button', { name: labels.download, exact: true }).click()
      await page.getByRole('button', { name: labels.prepare, exact: true }).click()
      await page.getByRole('button', { name: labels.part, exact: true }).click()
      await expect(page.getByRole('alert').filter({ hasText: errors.code.download!.changed! })).toBeVisible()
    })

    test('a failed export reads the code out of the blob', async ({ page }) => {
      await api(page, (path, route) => {
        if (path.endsWith('/results/export')) return failure(route, 404, 'selection.notFinalized')
        if (path.endsWith('/results')) return json(route, { selectionVersionId: photoId, versionNumber: 1, finalizedAt: '2026-10-17T00:00:00Z', total: 0, notesCount: 0, items: [], nextCursor: null })
        return json(route, null)
      })
      await page.goto(`/studio/albums/${albumId}/results?studio=${studioId}`)
      const results = JSON.parse(readFileSync(`i18n/locales/${language}/results.json`, 'utf8')) as { export: string }
      await page.getByRole('button', { name: results.export, exact: true }).click()
      await page.getByRole('button', { name: 'Selection CSV' }).click()
      await expect(page.getByText(errors.code.selection!.notFinalized!, { exact: true })).toBeVisible()
      await expectNoRawText(page)
    })

    test('resending the verification email says why it failed', async ({ page }) => {
      await api(page, (path, route) => path === '/api/auth/send-verification-email'
        ? json(route, { message: 'Too many requests' }, 429)
        : json(route, null))
      await page.goto('/studio')
      await hydrated(page)
      await page.locator('input[name="email"]').fill('owner@example.com')
      await page.getByRole('button', { name: account.resend! }).click()
      await expect(page.getByRole('status').filter({ hasText: errors.auth.tooManyAttempts! })).toBeVisible()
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
      await openFinalizedAlbum(page, language, route => failure(route, 503, 'drive.busy'))
      await page.getByRole('button', { name: labels.original }).click()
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

    await page.getByRole('contentinfo').getByRole('button', { name: /^Language: / }).click()
    await page.getByRole('menuitemradio', { name: '日本語' }).click()
    await expect(page.getByRole('status').filter({ hasText: dictionary('ja').auth.invalidCredentials! })).toBeVisible()
  })
})
