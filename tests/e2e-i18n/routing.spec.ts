import { get } from 'node:http'
import { expect, test, type APIResponse, type Page } from '@playwright/test'

const albumPath = '/album/11111111-1111-4111-8111-111111111111'

async function lang(response: APIResponse): Promise<string | undefined> {
  return (await response.text()).match(/<html[^>]*\slang="([^"]*)"/)?.[1]
}

/** Playwright's request context always adds Accept-Language, so send this one with node. */
function getWithoutHeaders(url: string): Promise<string> {
  return new Promise((resolve, reject) => {
    get(url, (response) => {
      let body = ''
      response.setEncoding('utf8')
      response.on('data', chunk => { body += chunk })
      response.on('end', () => resolve(body))
    }).on('error', reject)
  })
}

async function mockApi(page: Page) {
  // Matched on the pathname: a `**/api/**` glob would also swallow dev-server modules under an `api/` folder.
  await page.route(url => url.pathname.startsWith('/api/'), route => route.fulfill({ status: 200, contentType: 'application/json', body: 'null' }))
}

async function hydrated(page: Page) {
  await page.waitForFunction(() => (document.querySelector('#__nuxt') as { __vue_app__?: { $nuxt: { isHydrating: boolean } } } | null)?.__vue_app__?.$nuxt.isHydrating === false)
}

test('public URL decides the language', async ({ request }) => {
  for (const [prefix, expected] of [['', 'en'], ['/vi', 'vi'], ['/ja', 'ja']] as const) {
    for (const path of ['/', '/create', '/tools/file-filter']) {
      const url = prefix && path === '/' ? prefix : `${prefix}${path}`
      const response = await request.get(url, { headers: { 'accept-language': 'ja', cookie: 'zeno_lang_studio=vi' } })
      expect(response.status(), url).toBe(200)
      expect(await lang(response), url).toBe(expected)
    }
  }
})

test('the default prefix redirects', async ({ request }) => {
  const response = await request.get('/en/create?a=1', { maxRedirects: 0 })
  expect(response.status()).toBe(302)
  expect(response.headers().location).toBe('/create?a=1')
})

test('other pages follow the visitor', async ({ request, baseURL }) => {
  const studio = async (headers: Record<string, string>) => lang(await request.get('/studio', { headers }))
  expect(await studio({ 'accept-language': 'ja-JP' })).toBe('ja')
  expect(await studio({ 'accept-language': 'ja-JP', cookie: 'zeno_lang_studio=vi' })).toBe('vi')
  expect(await studio({ 'accept-language': 'ja-JP', cookie: 'zeno_lang_studio=xx' })).toBe('ja')
  expect(await studio({ 'accept-language': 'ja-JP', cookie: 'zeno_lang_studio=%E0%A4%A' })).toBe('ja')
  expect(await getWithoutHeaders(`${baseURL}/studio`)).toMatch(/<html[^>]*\slang="en"/)
})

test('customer and studio choices are separate', async ({ request }) => {
  const headers = { cookie: 'zeno_lang_studio=vi; zeno_lang_client=ja' }
  expect(await lang(await request.get('/studio', { headers }))).toBe('vi')
  expect(await lang(await request.get(`${albumPath}?token=x`, { headers }))).toBe('ja')
})

test('concurrent visitors do not mix', async ({ request }) => {
  const wanted = Array.from({ length: 20 }, (_, index) => index % 2 ? 'vi' : 'ja')
  const received = await Promise.all(wanted.map(async locale => lang(await request.get('/studio', { headers: { 'accept-language': locale } }))))
  expect(received).toEqual(wanted)
})

test('private pages have no prefix', async ({ request }) => {
  for (const path of ['/ja/studio', `/ja${albumPath}`]) {
    expect((await request.get(path)).status(), path).toBe(404)
  }
})

test('negotiated pages are not shared by caches', async ({ request }) => {
  const headers = (await request.get('/studio')).headers()
  expect(headers.vary).toContain('Cookie')
  expect(headers.vary).toContain('Accept-Language')
  expect(headers['cache-control']).toBe('private, no-cache')
})

test.describe('in a Japanese browser', () => {
  test.use({ locale: 'ja-JP' })

  test('no hydration mismatch', async ({ page }) => {
    const mismatches: string[] = []
    page.on('console', message => { if (/hydration/i.test(message.text())) mismatches.push(message.text()) })
    await mockApi(page)
    for (const path of ['/ja', '/studio']) {
      await page.goto(path)
      await hydrated(page)
      await expect(page.locator('html')).toHaveAttribute('lang', 'ja')
    }
    expect(mismatches).toEqual([])
  })
})

test('moving between languages keeps the page, its input and its scroll position', async ({ page }) => {
  await mockApi(page)
  await page.setViewportSize({ width: 390, height: 500 })
  await page.goto('/create')
  await hydrated(page)
  const title = page.locator('input[name="album-title"]')
  await title.fill('Mai & Quang')
  await page.evaluate(() => { (window as { sameDocument?: boolean }).sameDocument = true; window.scrollTo(0, 120) })
  const push = (path: string) => page.evaluate(async (path) => {
    const root = document.querySelector('#__nuxt') as unknown as { __vue_app__: { $nuxt: { $router: { push(to: { path: string; force: boolean }): Promise<unknown> } } } }
    // `force`: the router treats a page's prefixed aliases as the location it is already on.
    await root.__vue_app__.$nuxt.$router.push({ path, force: true })
  }, path)

  await push('/ja/create')
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja')
  await expect(title).toHaveValue('Mai & Quang')
  expect(await page.evaluate(() => window.scrollY)).toBe(120)
  expect(await page.evaluate(() => (window as { sameDocument?: boolean }).sameDocument)).toBe(true)

  await page.goBack()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(title).toHaveValue('Mai & Quang')

  // A private page follows the visitor's choice, not the public URL they came from.
  await push('/studio')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')

  await push('/en/create')
  await expect.poll(() => new URL(page.url()).pathname).toBe('/create')
})

test.describe('when a dictionary has gone missing since the tab was opened', () => {
  /** Opens the English home page, then blocks the Japanese dictionary until a new document is requested. */
  async function openWithStaleDictionary(page: Page, baseURL: string) {
    const stale = { blocked: true }
    await mockApi(page)
    await page.context().addCookies([{ name: 'zeno_lang_studio', value: 'ja', url: baseURL }])
    await page.route(url => url.pathname.includes('/i18n/locales/ja/'), route => stale.blocked ? route.abort() : route.continue())
    await page.goto('/')
    await hydrated(page)
    page.on('request', (request) => { if (request.isNavigationRequest()) stale.blocked = false })
  }

  test('a link loads the destination afresh in its language', async ({ page, baseURL }) => {
    await openWithStaleDictionary(page, baseURL!)
    await page.locator('footer a[href="/studio"]').click()
    await expect(page).toHaveURL(/\/studio$/)
    await expect(page.locator('html')).toHaveAttribute('lang', 'ja')
  })

  /** A Japanese entry, then an English one loaded afresh, so that Japanese is not loaded when Back asks for it. */
  async function openWithJapaneseBehind(page: Page, baseURL: string) {
    const stale = { blocked: false }
    await mockApi(page)
    await page.context().addCookies([{ name: 'zeno_lang_studio', value: 'en', url: baseURL }])
    await page.route(url => url.pathname.includes('/i18n/locales/ja/'), route => stale.blocked ? route.abort() : route.continue())
    await page.goto('/ja/create')
    await hydrated(page)
    await page.evaluate(async () => {
      const root = document.querySelector('#__nuxt') as unknown as { __vue_app__: { $nuxt: { $router: { push(to: { path: string; force: boolean }): Promise<unknown> } } } }
      // `force`: the router treats a page's prefixed aliases as the location it is already on.
      await root.__vue_app__.$nuxt.$router.push({ path: '/create', force: true })
    })
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await page.reload()
    await hydrated(page)
    stale.blocked = true
    page.on('request', (request) => { if (request.isNavigationRequest()) stale.blocked = false })
    return stale
  }
  const shows = async (page: Page, path: string, language: string) => {
    await expect.poll(() => new URL(page.url()).pathname).toBe(path)
    await expect(page.locator('html')).toHaveAttribute('lang', language)
  }

  test('Back and Forward load each entry in its language', async ({ page, baseURL }) => {
    await openWithJapaneseBehind(page, baseURL!)
    await page.goBack()
    await shows(page, '/ja/create', 'ja')
    // The server's page already says `ja`; Forward means nothing to the router until it has hydrated.
    await hydrated(page)
    await page.goForward()
    await shows(page, '/create', 'en')
  })

  test('Back and Forward still move when that reload was already tried', async ({ page, baseURL }) => {
    await openWithJapaneseBehind(page, baseURL!)
    await page.evaluate(() => sessionStorage.setItem('nuxt:reload', JSON.stringify({ path: '/ja/create', expires: Date.now() + 60_000 })))
    await page.goBack()
    await shows(page, '/ja/create', 'en')
    await page.goForward()
    await shows(page, '/create', 'en')
  })

  test('a link still works when that reload was already tried', async ({ page, baseURL }) => {
    await openWithStaleDictionary(page, baseURL!)
    // The marker `reloadNuxtApp` leaves to stop a reload loop.
    await page.evaluate(() => sessionStorage.setItem('nuxt:reload', JSON.stringify({ path: '/studio', expires: Date.now() + 60_000 })))
    await page.locator('footer a[href="/studio"]').click()
    await expect(page).toHaveURL(/\/studio$/)
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  })
})
