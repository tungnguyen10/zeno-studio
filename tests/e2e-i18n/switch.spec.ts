import { expect, test, type Page } from '@playwright/test'

const albumPath = '/album/11111111-1111-4111-8111-111111111111'
const JA_DICTIONARY = (url: URL) => url.pathname.includes('locales/ja')

type TestRouter = {
  push(to: { path: string; force?: boolean }): Promise<unknown>
  beforeResolve(guard: () => unknown): () => void
}
type TestWindow = Window & { sameDocument?: boolean; release?: () => void }
type NuxtRoot = Element & { __vue_app__?: { $nuxt: { isHydrating: boolean; $router: TestRouter } } }

async function mockApi(page: Page) {
  await page.route(url => url.pathname.startsWith('/api/'), route => route.fulfill({ status: 200, contentType: 'application/json', body: 'null' }))
}

async function open(page: Page, path: string) {
  await mockApi(page)
  await page.goto(path)
  await page.waitForFunction(() => (document.querySelector('#__nuxt') as NuxtRoot | null)?.__vue_app__?.$nuxt.isHydrating === false)
}

function languageSwitch(page: Page, landmark: 'banner' | 'contentinfo' = 'contentinfo') {
  return page.getByRole(landmark).getByRole('button', { name: /^(Language|Ngôn ngữ|言語): / })
}

async function choose(page: Page, label: string, landmark?: 'banner' | 'contentinfo') {
  await languageSwitch(page, landmark).click()
  await page.getByRole('menuitemradio', { name: label }).click()
}

const html = (page: Page) => page.locator('html')
const pathname = (page: Page) => new URL(page.url()).pathname
const languageCookies = async (page: Page) => (await page.context().cookies()).filter(cookie => cookie.name.startsWith('zeno_lang_'))

async function delayJapanese(page: Page, ms: number) {
  await page.route(JA_DICTIONARY, async (route) => {
    await new Promise(resolve => setTimeout(resolve, ms))
    await route.continue()
  })
}

const push = (page: Page, path: string) => page.evaluate((path) => {
  // Not awaited: some tests hold the navigation open. `force` covers a page's prefixed aliases.
  void (document.querySelector('#__nuxt') as NuxtRoot).__vue_app__!.$nuxt.$router.push({ path, force: true })
}, path)

/** Holds the next navigation just before it is confirmed. `false` cancels it instead. */
const interceptNextNavigation = (page: Page, mode: 'hold' | 'cancel') => page.evaluate((mode) => {
  const router = (document.querySelector('#__nuxt') as NuxtRoot).__vue_app__!.$nuxt.$router
  const remove = router.beforeResolve(() => {
    remove()
    return new Promise<boolean>((resolve) => {
      if (mode === 'cancel') resolve(false)
      ;(window as TestWindow).release = () => resolve(true)
    })
  })
}, mode)

const held = (page: Page) => page.waitForFunction(() => !!(window as TestWindow).release)
const release = (page: Page) => page.evaluate(() => (window as TestWindow).release!())

test('keeps the form', async ({ page }) => {
  await open(page, '/create')
  const title = page.locator('input[name="album-title"]')
  await title.fill('Mai & Quang')
  await page.evaluate(() => { (window as TestWindow).sameDocument = true })
  await choose(page, '日本語')
  await expect(page).toHaveURL(/\/ja\/create$/)
  await expect(html(page)).toHaveAttribute('lang', 'ja')
  // First: a reloaded page would have lost the title too, and this says why.
  expect(await page.evaluate(() => (window as TestWindow).sameDocument)).toBe(true)
  await expect(title).toHaveValue('Mai & Quang')
})

test('keeps the scroll position', async ({ page }) => {
  await open(page, '/')
  await languageSwitch(page).scrollIntoViewIfNeeded()
  const before = await page.evaluate(() => window.scrollY)
  expect(before).toBeGreaterThan(200)
  await choose(page, '日本語')
  await expect(page).toHaveURL(/\/ja$/)
  await expect(html(page)).toHaveAttribute('lang', 'ja')
  expect(Math.abs(await page.evaluate(() => window.scrollY) - before)).toBeLessThan(200)
})

test('keeps the query and hash', async ({ page }) => {
  await open(page, '/create?ref=a#form')
  await choose(page, '日本語')
  await expect(html(page)).toHaveAttribute('lang', 'ja')
  const url = new URL(page.url())
  expect(url.pathname + url.search + url.hash).toBe('/ja/create?ref=a#form')
})

test('Back leaves the page', async ({ page }) => {
  await open(page, '/tools/file-filter')
  await page.getByRole('contentinfo').locator('a[href="/create"]').click()
  await expect(page).toHaveURL(/\/create$/)
  await choose(page, '日本語')
  await expect(page).toHaveURL(/\/ja\/create$/)
  await choose(page, 'Tiếng Việt')
  await expect(page).toHaveURL(/\/vi\/create$/)
  await page.goBack()
  await expect(page).toHaveURL(/\/tools\/file-filter$/)
})

test('stays in place on private pages and remembers the studio choice', async ({ page }) => {
  await open(page, '/studio')
  await choose(page, '日本語')
  await expect(html(page)).toHaveAttribute('lang', 'ja')
  expect(pathname(page)).toBe('/studio')

  const cookies = await languageCookies(page)
  expect(cookies).toHaveLength(1)
  // `Secure` is left out only on the plain-HTTP dev server.
  expect(cookies[0]).toMatchObject({ name: 'zeno_lang_studio', value: 'ja', path: '/', sameSite: 'Lax', httpOnly: false })
  const year = 60 * 60 * 24 * 365
  expect(cookies[0]!.expires - Date.now() / 1000).toBeGreaterThan(year - 60)
  expect(cookies[0]!.expires - Date.now() / 1000).toBeLessThanOrEqual(year + 60)

  await page.reload()
  await expect(html(page)).toHaveAttribute('lang', 'ja')
})

test('signed-in studios switch from the account menu', async ({ page }) => {
  const replies: Record<string, unknown> = {
    '/api/auth/get-session': { user: { id: 'u', email: 'owner@example.test', emailVerified: true }, session: { id: 's' } },
    '/api/studio': { studios: [{ id: '22222222-2222-4222-8222-222222222222', name: 'Studio', role: 'owner' }] },
    '/api/admin/access': { isAdmin: false },
  }
  await page.route(url => url.pathname.startsWith('/api/'), route => route.fulfill({ json: replies[new URL(route.request().url()).pathname] ?? { albums: [] } }))
  await page.goto('/studio')
  const account = page.getByRole('banner').getByRole('button', { name: 'Account' })
  await account.click()

  // Escape closes the open language menu first, then the account menu.
  const language = languageSwitch(page, 'banner')
  await language.click()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toBeHidden()
  await expect(language).toBeFocused()
  await expect(language).toBeVisible()

  await choose(page, '日本語', 'banner')
  await expect(html(page)).toHaveAttribute('lang', 'ja')
  await expect(language).toContainText('日本語')
  await page.keyboard.press('Escape')
  await expect(language).toBeHidden()
})

test('a customer choice is stored apart from the studio one', async ({ page }) => {
  await open(page, `${albumPath}?token=x`)
  await choose(page, '日本語', 'banner')
  await expect(html(page)).toHaveAttribute('lang', 'ja')
  expect((await languageCookies(page)).map(cookie => [cookie.name, cookie.value])).toEqual([['zeno_lang_client', 'ja']])
})

test.describe('last choice wins', () => {
  for (const [path, expected] of [['/studio', '/studio'], ['/create', '/vi/create']] as const) {
    test(`on ${path}`, async ({ page }) => {
      await delayJapanese(page, 1000)
      await open(page, path)
      await choose(page, '日本語')
      await choose(page, 'Tiếng Việt')
      await page.waitForTimeout(1500)
      await expect(html(page)).toHaveAttribute('lang', 'vi')
      expect(pathname(page)).toBe(expected)
      expect((await languageCookies(page)).map(cookie => cookie.value)).toEqual(['vi'])
    })
  }
})

test('choosing the current language again drops the one still loading', async ({ page }) => {
  await delayJapanese(page, 1000)
  await open(page, '/studio')
  await choose(page, '日本語')
  await choose(page, 'English')
  await page.waitForTimeout(1500)
  await expect(html(page)).toHaveAttribute('lang', 'en')
})

test('a failed download is harmless', async ({ page }) => {
  await page.route(JA_DICTIONARY, route => route.abort())
  await open(page, '/')
  await choose(page, '日本語')
  await expect(page.getByRole('alert').filter({ hasText: "Couldn't change the language. Try again." })).toBeVisible()
  await expect(html(page)).toHaveAttribute('lang', 'en')
  await expect(languageSwitch(page)).toContainText('English')
  expect(pathname(page)).toBe('/')
  expect(await languageCookies(page)).toEqual([])
})

test('a superseded failed download is not reported', async ({ page }) => {
  await page.route(JA_DICTIONARY, async (route) => {
    await new Promise(resolve => setTimeout(resolve, 1000))
    await route.abort()
  })
  await open(page, '/studio')
  await choose(page, '日本語')
  await choose(page, 'Tiếng Việt')
  await expect(html(page)).toHaveAttribute('lang', 'vi')
  await page.waitForTimeout(1500)
  await expect(page.getByRole('contentinfo').getByRole('alert')).toHaveCount(0)
})

test('a failed download in the header leaves the switch on screen', async ({ page }) => {
  // With the menu still growing, WebKit's automated click scrolls the page first, and scrolled WebKit reports
  // the header's fixed notice as off screen. This test is about where the notice sits, so nothing moves.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route(JA_DICTIONARY, route => route.abort())
  for (const width of [320, 390, 640, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    await open(page, '/')
    await choose(page, '日本語', 'banner')
    const alert = page.getByRole('banner').getByRole('alert')
    await expect(alert).toBeVisible()
    await expect(languageSwitch(page, 'banner')).toBeInViewport({ ratio: 1 })
    await expect(alert).toBeInViewport({ ratio: 1 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `${width}px`).toBeLessThanOrEqual(width)
  }
})

test('a failed download in the album header leaves the switch on screen', async ({ page }) => {
  const json = (body: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
  await page.route(url => url.pathname.startsWith('/api/'), route => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/studio') return route.fulfill(json({ studios: [{ id: 's1', name: 'Zed', role: 'owner' }] }))
    if (path.endsWith('/photos')) return route.fulfill(json({ items: [], nextCursor: null, total: 0, selectedCount: 0 }))
    if (path.endsWith('/albums/a1')) return route.fulfill(json({
      id: 'a1', title: 'Mai', status: 'PUBLISHED', currentCycle: 1, expiresAt: '2030-01-01T00:00:00Z', canFinalize: true, hasResults: false, previousCount: 0,
      settings: { limitKind: 'unlimited', limitMin: null, limitMax: null }, photoCount: 0, selectedCount: 0, noteCount: 0,
      canEditDownloadSettings: true, downloadSettings: { enabled: false, allowSingle: true, allowSelected: true, allowAll: false, availableWhen: 'anytime' },
    }))
    return route.fulfill(json(null))
  })
  await page.route(JA_DICTIONARY, route => route.abort())
  for (const width of [320, 640, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/studio/albums/a1?studio=s1')
    await expect(page.getByRole('heading', { level: 1, name: 'Mai' })).toBeVisible()
    await choose(page, '日本語', 'banner')
    const alert = page.getByRole('banner').getByRole('alert')
    await expect(alert).toBeVisible()
    await expect(languageSwitch(page, 'banner')).toBeInViewport({ ratio: 1 })
    await expect(alert).toBeInViewport({ ratio: 1 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `${width}px`).toBeLessThanOrEqual(width)
  }
})

test.describe('navigation and language stay together', () => {
  test('a language is applied only once its page is confirmed', async ({ page }) => {
    await open(page, '/create')
    await interceptNextNavigation(page, 'hold')
    await push(page, '/ja/create')
    await held(page)
    await expect(html(page)).toHaveAttribute('lang', 'en')
    await release(page)
    await expect(html(page)).toHaveAttribute('lang', 'ja')
  })

  test('a cancelled navigation changes nothing', async ({ page }) => {
    await open(page, '/create')
    await interceptNextNavigation(page, 'cancel')
    await push(page, '/ja/create')
    await held(page)
    await page.waitForTimeout(300)
    expect(pathname(page)).toBe('/create')
    await expect(html(page)).toHaveAttribute('lang', 'en')
  })

  test('choosing a language on the way to a public page keeps the destination', async ({ page }) => {
    await open(page, '/studio')
    await interceptNextNavigation(page, 'hold')
    await page.getByRole('contentinfo').locator('a[href="/create"]').click()
    await held(page)
    await choose(page, '日本語')
    await expect(page).toHaveURL(/\/ja\/create$/)
    await expect(html(page)).toHaveAttribute('lang', 'ja')
    await release(page)
    await page.waitForTimeout(300)
    expect(pathname(page)).toBe('/ja/create')
    await expect(html(page)).toHaveAttribute('lang', 'ja')
  })

  test('choosing a language on the way to a private page applies it on arrival', async ({ page }) => {
    await open(page, '/create')
    await interceptNextNavigation(page, 'hold')
    await page.getByRole('contentinfo').locator('a[href="/studio"]').click()
    await held(page)
    await choose(page, '日本語')
    await expect.poll(async () => (await languageCookies(page)).map(cookie => cookie.value)).toEqual(['ja'])
    // The public page still on screen keeps the language of its URL.
    await expect(html(page)).toHaveAttribute('lang', 'en')
    await release(page)
    await expect(page).toHaveURL(/\/studio$/)
    await expect(html(page)).toHaveAttribute('lang', 'ja')
  })
})

test.describe('suggestion', () => {
  test.use({ locale: 'ja-JP' })
  const question = '日本語で表示しますか？'

  test('offers the browser language and goes there', async ({ page }) => {
    await open(page, '/')
    await expect(page.getByText(question)).toBeVisible()
    await page.getByRole('button', { name: '日本語で表示' }).click()
    await expect(page).toHaveURL(/\/ja$/)
    await expect(html(page)).toHaveAttribute('lang', 'ja')
    await expect(page.getByText(question)).toBeHidden()
  })

  test('stays dismissed', async ({ page }) => {
    await open(page, '/')
    await page.getByRole('button', { name: '閉じる' }).click()
    await expect(page.getByText(question)).toBeHidden()
    expect(await page.evaluate(() => localStorage.getItem('zeno-lang-suggestion'))).not.toBeNull()
    await open(page, '/')
    await expect(languageSwitch(page)).toBeVisible()
    await expect(page.getByText(question)).toBeHidden()
  })

  test('can be dismissed when storage is blocked', async ({ page }) => {
    // Only this key: the dev server's own tools need storage to start.
    await page.addInitScript(() => {
      for (const method of ['getItem', 'setItem'] as const) {
        const original = Storage.prototype[method] as (...args: string[]) => string | null
        Storage.prototype[method] = function (this: Storage, ...args: string[]) {
          if (args[0] === 'zeno-lang-suggestion') throw new DOMException('blocked', 'SecurityError')
          return original.apply(this, args) as never
        }
      }
    })
    await open(page, '/')
    await page.getByRole('button', { name: '閉じる' }).click()
    await expect(page.getByText(question)).toBeHidden()
  })

  test('prefers the saved studio choice to the browser', async ({ page, baseURL }) => {
    await page.context().addCookies([{ name: 'zeno_lang_studio', value: 'en', url: baseURL! }])
    await open(page, '/')
    await expect(languageSwitch(page)).toBeVisible()
    await expect(page.getByText(question)).toBeHidden()
  })

  test('never shows on a matching or private page', async ({ page }) => {
    for (const path of ['/ja', `${albumPath}?token=x`]) {
      await open(page, path)
      await expect(page.getByText(question)).toBeHidden()
    }
  })
})

test('links keep the language', async ({ page }) => {
  await open(page, '/ja')
  const footer = page.getByRole('contentinfo')
  await expect(footer.getByRole('link', { name: 'アルバムを作成' })).toHaveAttribute('href', '/ja/create')
  await expect(footer.getByRole('link', { name: 'スタジオ' })).toHaveAttribute('href', '/studio')
  await expect(footer.getByRole('link', { name: 'Zeno Studio – ホーム' })).toHaveAttribute('href', '/ja')
  await expect(page.getByRole('banner').getByRole('link', { name: 'Zeno Studio – ホーム' })).toHaveAttribute('href', '/ja')
})

test('narrow screens', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  for (const path of ['/', '/vi', '/ja', '/create', '/vi/create', '/ja/create', '/studio', '/vi/tools/file-filter', `${albumPath}?token=x`]) {
    await open(page, path)
    await expect(languageSwitch(page, 'banner')).toBeInViewport({ ratio: 1 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(320)
  }
})

test.describe('language menu', () => {
  const items = (page: Page) => page.getByRole('menu').getByRole('menuitemradio')

  test('lists the languages with flags and marks the current one', async ({ page }) => {
    await open(page, '/ja')
    const button = languageSwitch(page, 'banner')
    await expect(button).toHaveAccessibleName('言語: 日本語')
    await expect(button).toHaveAttribute('aria-haspopup', 'menu')
    await expect(button.locator('svg[aria-hidden="true"]').first()).toBeVisible()
    await button.click()
    await expect(page.getByRole('menu', { name: '言語' })).toBeVisible()
    await expect(items(page)).toHaveText(['Tiếng Việt', 'English', '日本語'])
    for (const [index, lang, checked] of [[0, 'vi', 'false'], [1, 'en', 'false'], [2, 'ja', 'true']] as const) {
      const item = items(page).nth(index)
      await expect(item).toHaveAttribute('aria-checked', checked)
      await expect(item).toHaveAttribute('lang', lang)
      await expect(item.locator('svg[aria-hidden="true"]').first()).toBeVisible()
    }
    // Each language has its own flag.
    expect(new Set(await items(page).evaluateAll(list => list.map(item => item.querySelector('svg')!.innerHTML))).size).toBe(3)
  })

  test('works from the keyboard', async ({ page }) => {
    await open(page, '/create')
    const button = languageSwitch(page, 'banner')
    await button.focus()
    await page.keyboard.press('Enter')
    await expect(items(page).filter({ hasText: 'English' })).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(items(page).filter({ hasText: '日本語' })).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(items(page).filter({ hasText: 'Tiếng Việt' })).toBeFocused()
    await page.keyboard.press('ArrowUp')
    await expect(items(page).filter({ hasText: '日本語' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toBeHidden()
    await expect(button).toBeFocused()

    await page.keyboard.press('Enter')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/ja\/create$/)
    await expect(html(page)).toHaveAttribute('lang', 'ja')
    await expect(languageSwitch(page, 'banner')).toBeFocused()
  })

  test('still closes with Escape after a press beside its items', async ({ page }) => {
    await open(page, '/')
    const button = languageSwitch(page, 'banner')
    await button.click()
    // The padding above the first item, clear of the rounded corners.
    await page.getByRole('menu').click({ position: { x: 100, y: 3 } })
    await page.keyboard.press('ArrowUp')
    await expect(items(page).filter({ hasText: '日本語' })).toBeFocused()
    await page.getByRole('menu').click({ position: { x: 100, y: 3 } })
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toBeHidden()
    await expect(button).toBeFocused()
  })

  test('is a flag button on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await open(page, '/vi')
    const button = languageSwitch(page, 'banner')
    await expect(button).toHaveAccessibleName('Ngôn ngữ: Tiếng Việt')
    await expect(button.getByText('Tiếng Việt')).toBeHidden()
    const box = (await button.boundingBox())!
    expect(box.width).toBeGreaterThanOrEqual(44)
    expect(box.height).toBeGreaterThanOrEqual(44)
    await page.setViewportSize({ width: 1440, height: 900 })
    await expect(button.getByText('Tiếng Việt')).toBeVisible()
  })

  test('opens inside the screen from the header and the footer', async ({ page }) => {
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 700 })
      await open(page, '/')
      for (const landmark of ['banner', 'contentinfo'] as const) {
        const button = languageSwitch(page, landmark)
        await button.click()
        await expect(page.getByRole('menu'), `${landmark} ${width}px`).toBeInViewport({ ratio: 1 })
        await button.click()
        await expect(page.getByRole('menu')).toBeHidden()
      }
    }
  })
})

test('the language menu opens with a short animation, unless motion is reduced', async ({ page }) => {
  const animation = () => page.getByRole('menu').evaluate(menu => [getComputedStyle(menu).animationName, getComputedStyle(menu).animationDuration])
  await open(page, '/')
  await languageSwitch(page, 'banner').click()
  expect(await animation()).toEqual(['menu-pop', '0.18s'])
  await page.keyboard.press('Escape')

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await languageSwitch(page, 'banner').click()
  expect((await animation())[0]).toBe('none')
})
