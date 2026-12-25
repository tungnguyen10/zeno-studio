import { expect, test, type Page } from '@playwright/test'
import { CONTENT_PAGES } from '../../shared/content-pages'
import { LOCALES, LOCALE_LABELS, localePath, type Locale } from '../../shared/i18n/locale'
import { pageContent } from '../support/page-content'

type TestRouter = { push(to: { path: string }): Promise<unknown> }
type NuxtRoot = Element & { __vue_app__?: { $nuxt: { isHydrating: boolean; $router: TestRouter } } }

const SELECTION = '/features/photo-selection'
const albumPath = '/album/11111111-1111-4111-8111-111111111111'
const at = (path: string, locale: Locale) => localePath(path, locale, LOCALES)
const decode = (html: string) => html.replaceAll('&#x2F;', '/').replaceAll('&#39;', '\'').replaceAll('&#x27;', '\'').replaceAll('&quot;', '"').replaceAll('&amp;', '&')
const tags = (html: string) => html.match(/<(?:meta|link)\b[^>]*>/g) ?? []
const attr = (element: string | undefined, name: string) => element?.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1]

async function open(page: Page, path: string) {
  await page.route(url => url.pathname.startsWith('/api/'), route => route.fulfill({ status: 200, contentType: 'application/json', body: 'null' }))
  await page.goto(path)
  await page.waitForFunction(() => (document.querySelector('#__nuxt') as NuxtRoot | null)?.__vue_app__?.$nuxt.isHydrating === false)
}

async function choose(page: Page, locale: Locale) {
  await page.getByRole('contentinfo').getByRole('button', { name: /^(Language|Ngôn ngữ|言語): / }).click()
  await page.getByRole('menuitemradio', { name: LOCALE_LABELS[locale] }).click()
}

async function expectPage(page: Page, path: string, locale: Locale) {
  const { meta, body } = pageContent(path, locale)
  await expect(page).toHaveURL(url => url.pathname === at(path, locale))
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(body.heading)
  await expect(page).toHaveTitle(meta.title)
  await expect(page.locator('html')).toHaveAttribute('lang', locale)
}

for (const entry of CONTENT_PAGES) {
  for (const locale of LOCALES) {
    test(`${at(entry.path, locale)} is complete before any script runs`, async ({ request, baseURL }) => {
      const origin = new URL(baseURL!).origin
      const response = await request.get(at(entry.path, locale))
      expect(response.status()).toBe(200)
      const html = decode(await response.text())
      const { meta, body } = pageContent(entry.path, locale)
      const head = tags(html)
      const visible = html.replace(/<script\b[\s\S]*?<\/script>/g, '')

      expect(html).toMatch(new RegExp(`<html[^>]*\\slang="${locale}"`))
      expect(html).toContain(`<title>${meta.title}</title>`)
      expect(attr(head.find(tag => attr(tag, 'name') === 'description'), 'content')).toBe(meta.description)
      expect(head.filter(tag => attr(tag, 'rel') === 'canonical').map(tag => attr(tag, 'href'))).toEqual([`${origin}${at(entry.path, locale)}`])
      expect(head.filter(tag => attr(tag, 'hreflang')).map(tag => [attr(tag, 'hreflang'), attr(tag, 'href')])).toEqual([
        ...LOCALES.map(item => [item, `${origin}${at(entry.path, item)}`]), ['x-default', `${origin}${entry.path}`],
      ])
      expect(visible.match(/<h1\b/g)).toHaveLength(1)
      expect(visible).toContain(body.heading)
      expect(visible).toContain(body.answer)
      for (const section of body.sections) expect(visible, section.id).toContain(section.title)
      expect(visible).not.toMatch(/\b(content|common)\.[a-z]/)

      const graph = JSON.parse(html.match(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/)![1]!)['@graph'] as Array<{ '@type': string }>
      expect(graph.map(node => node['@type'])).toEqual(entry.kind === 'guide' ? ['BreadcrumbList', 'Article'] : ['BreadcrumbList'])
    })
  }
}

test('text, title and address agree after a language change, Back and Forward', async ({ page }) => {
  await open(page, SELECTION)
  await expectPage(page, SELECTION, 'en')
  await page.evaluate(path => void (document.querySelector('#__nuxt') as NuxtRoot).__vue_app__!.$nuxt.$router.push({ path }), '/create')
  await expect(page.locator('input[name="album-title"]')).toBeVisible()
  await page.goBack()
  await expectPage(page, SELECTION, 'en')
  await choose(page, 'ja')
  await expectPage(page, SELECTION, 'ja')
  await choose(page, 'vi')
  await expectPage(page, SELECTION, 'vi')
  await page.goForward()
  await expect(page.locator('input[name="album-title"]')).toBeVisible()
  await page.goBack()
  await expectPage(page, SELECTION, 'vi')
})

test('leaving for a page that is in another language breaks nothing', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => { if (message.type() === 'error' && /TypeError|Unhandled/.test(message.text())) errors.push(message.text()) })
  // The saved choice decides `/studio`; the address decides the guide.
  await page.context().addCookies([{ name: 'zeno_lang_studio', value: 'en', url: 'http://127.0.0.1:43627' }])
  await open(page, at(SELECTION, 'ja'))
  await page.getByRole('contentinfo').getByRole('link', { name: 'スタジオ', exact: true }).click()
  await expect(page).toHaveURL(url => url.pathname === '/studio')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  expect(errors).toEqual([])
})

test('a missing content file reloads the target page', async ({ page }) => {
  await open(page, '/create')
  await page.route(url => url.pathname.includes('i18n/content/'), route => route.abort())
  const reloaded = page.waitForRequest(request => request.isNavigationRequest() && new URL(request.url()).pathname === SELECTION)
  await page.evaluate(path => void (document.querySelector('#__nuxt') as NuxtRoot).__vue_app__!.$nuxt.$router.push({ path }), SELECTION)
  await reloaded
  await expectPage(page, SELECTION, 'en')
})

test('a link to a content page still works when that reload was already tried', async ({ page }) => {
  await page.route(/content.*photo-selection/, route => route.abort())
  await open(page, '/create')
  await page.evaluate(path => sessionStorage.setItem('nuxt:reload', JSON.stringify({ path, expires: Date.now() + 60_000 })), SELECTION)
  await page.getByRole('contentinfo').locator(`a[href="${SELECTION}"]`).click()
  await expect(page).toHaveURL(SELECTION)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(pageContent(SELECTION, 'en').body.heading)
})

test('near-miss addresses do not exist', async ({ request }) => {
  for (const path of ['/guides/unknown', '/vi/guides/unknown', '/features/unknown', '/JA/features/photo-selection', '/features/Photo-Selection', '/vi/features/Photo-Selection']) {
    expect((await request.get(path)).status(), path).toBe(404)
  }
})

test('a trailing slash and a query keep one clean canonical', async ({ request, baseURL }) => {
  const head = tags(await (await request.get(`${SELECTION}/?token=secret`)).text())
  expect(head.filter(tag => attr(tag, 'rel') === 'canonical').map(tag => attr(tag, 'href'))).toEqual([`${new URL(baseURL!).origin}${SELECTION}`])
  expect(head.filter(tag => tag.includes('secret'))).toEqual([])
})

test('an album page carries no page content', async ({ request }) => {
  const html = decode(await (await request.get(`${albumPath}?token=x`)).text())
  for (const { path } of CONTENT_PAGES) {
    const { body } = pageContent(path, 'en')
    expect(html, path).not.toContain(body.heading)
    expect(html, path).not.toContain(body.answer)
  }
})

test('the sitemap dates content pages and llms.txt lists them', async ({ request, baseURL }) => {
  const origin = new URL(baseURL!).origin
  const [sitemap, llms] = await Promise.all(['/sitemap.xml', '/llms.txt'].map(async path => (await request.get(path)).text()))
  for (const entry of CONTENT_PAGES) {
    for (const locale of LOCALES) {
      const url = `${origin}${at(entry.path, locale)}`
      expect(sitemap).toContain(`<url><loc>${url}</loc><lastmod>${entry.updated}</lastmod></url>`)
      expect(llms).toContain(`- [${pageContent(entry.path, locale).meta.title}](${url}): `)
    }
  }
})

for (const locale of LOCALES) {
  test(`content pages in ${locale} fit every width and large text`, async ({ page }) => {
    for (const { path } of CONTENT_PAGES) {
      await open(page, at(path, locale))
      // Fonts differ between devices: spaced-out letters stand in for a wider one, which once pushed an address past the edge.
      await page.setViewportSize({ width: 320, height: 900 })
      await page.evaluate(() => { document.querySelector('main')!.style.letterSpacing = '.06em' })
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${path} at 320px in a wide font`).toBeLessThanOrEqual(320)
      await page.evaluate(() => { document.querySelector('main')!.style.letterSpacing = '' })
      for (const [width, fontSize] of [[320, 100], [320, 200], [390, 100], [768, 100], [1440, 100]] as const) {
        await page.setViewportSize({ width, height: 900 })
        await page.evaluate(size => { document.documentElement.style.fontSize = `${size}%` }, fontSize)
        const wide = await page.evaluate(() => {
          const limit = document.documentElement.clientWidth
          return [...document.querySelectorAll('main *')].filter(element => !element.closest('[role="region"]') && element.getBoundingClientRect().right > limit + 1).map(element => `${element.tagName} ${element.textContent!.trim().slice(0, 40)}`)
        })
        expect(wide, `${path} at ${width}px, text ${fontSize}%`).toEqual([])
        // At 200% the shared header is already wider than 320px on every public page.
        if (fontSize === 100) expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${path} at ${width}px`).toBeLessThanOrEqual(0)
      }
    }
  })

  test(`the footer links to both features in ${locale}`, async ({ request }) => {
    const footer = (await (await request.get(at('/create', locale))).text()).match(/<footer[\s\S]*<\/footer>/)![0]
    for (const path of ['/features/photo-selection', '/features/google-drive-gallery']) expect(footer).toContain(`href="${at(path, locale)}"`)
  })
}
