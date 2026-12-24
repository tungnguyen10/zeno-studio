import { expect, test, type Page } from '@playwright/test'

type NuxtRoot = Element & { __vue_app__?: { $nuxt: { isHydrating: boolean; $router: { push(path: string): Promise<unknown> } } } }
type CountingWindow = Window & { cookieListeners: number }

async function open(page: Page, path: string) {
  await page.route(url => url.pathname.startsWith('/api/'), route => route.fulfill({ status: 200, contentType: 'application/json', body: 'null' }))
  await page.goto(path)
  await page.waitForFunction(() => (document.querySelector('#__nuxt') as NuxtRoot | null)?.__vue_app__?.$nuxt.isHydrating === false)
}

// The default configuration enables Vietnamese only.
test('the vi prefix redirects to the unprefixed page', async ({ request }) => {
  const response = await request.get('/vi', { maxRedirects: 0 })
  expect(response.status()).toBe(302)
  expect(response.headers().location).toBe('/')
})

test('prefixes of disabled languages do not exist', async ({ request }) => {
  for (const path of ['/ja', '/en', '/ja/create', '/JA', '/En/create']) {
    expect((await request.get(path)).status(), path).toBe(404)
  }
})

test('vi pages declare no language alternates', async ({ request }) => {
  const html = await (await request.get('/create')).text()
  expect(html).toMatch(/<meta property="og:locale" content="vi_VN"/)
  expect(html).not.toContain('hreflang')
})

test('there is no language switch', async ({ page }) => {
  await open(page, '/')
  await expect(page.getByRole('button', { name: /^Ngôn ngữ/ })).toHaveCount(0)
  await expect(page.getByRole('menu')).toHaveCount(0)
})

test('browser and cookie preferences do not change the language', async ({ request }) => {
  const response = await request.get('/studio', { headers: { 'accept-language': 'ja', cookie: 'zeno_lang_studio=ja' } })
  expect(await response.text()).toMatch(/<html[^>]*\slang="vi"/)
  expect(response.headers().vary ?? '').not.toContain('Accept-Language')
  expect(response.headers()['cache-control'] ?? '').not.toContain('private')
})

test('the first page does not wait for a dictionary download', async ({ page }) => {
  await page.route(url => url.pathname.includes('i18n/locales/vi/'), route => route.abort())
  await open(page, '/create')
  const maximum = page.locator('input[name="max-count"]')
  await expect(maximum).toBeDisabled()
  await page.getByRole('checkbox', { name: 'Không giới hạn' }).uncheck()
  await expect(maximum).toBeEnabled()
})

test('client navigations do not add cookie listeners', async ({ page }) => {
  await page.addInitScript(() => {
    const counting = window as unknown as CountingWindow
    counting.cookieListeners = 0
    const store = (window as { cookieStore?: EventTarget }).cookieStore
    if (!store) return
    const { addEventListener, removeEventListener } = store
    store.addEventListener = (...args: Parameters<EventTarget['addEventListener']>) => {
      counting.cookieListeners++
      addEventListener.apply(store, args)
    }
    store.removeEventListener = (...args: Parameters<EventTarget['removeEventListener']>) => {
      counting.cookieListeners--
      removeEventListener.apply(store, args)
    }
  })
  await open(page, '/create')
  test.skip(!await page.evaluate(() => 'cookieStore' in window), 'no cookieStore in this browser')
  const listeners = () => page.evaluate(() => (window as unknown as CountingWindow).cookieListeners)
  const navigate = (path: string) => page.evaluate(async (path) => {
    await (document.querySelector('#__nuxt') as NuxtRoot).__vue_app__!.$nuxt.$router.push(path)
  }, path)

  // One round first, so listeners that belong to a page are counted on both sides.
  await navigate('/tools/file-filter')
  await navigate('/create')
  const before = await listeners()
  for (let round = 0; round < 5; round++) {
    await navigate('/tools/file-filter')
    await navigate('/create')
  }
  await expect.poll(listeners).toBe(before)
})
