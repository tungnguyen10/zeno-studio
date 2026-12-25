import { expect, test, type Page } from '@playwright/test'

type NuxtRoot = Element & { __vue_app__?: { $nuxt: { isHydrating: boolean } } }

async function open(page: Page, path: string) {
  await page.route(url => url.pathname.startsWith('/api/'), route => route.fulfill({ status: 200, contentType: 'application/json', body: 'null' }))
  await page.goto(path)
  await page.waitForFunction(() => (document.querySelector('#__nuxt') as NuxtRoot | null)?.__vue_app__?.$nuxt.isHydrating === false)
}

const head = (html: string) => html.match(/<(?:meta|link)\b[^>]*>/g) ?? []
const attr = (element: string | undefined, name: string) => element?.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1]
const jsonLd = (html: string) => JSON.parse(html.match(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/)![1]!)['@graph'] as Array<Record<string, any>>

const HOMES = [
  {
    path: '/', lang: 'en', tag: 'en-US', title: 'Zeno Studio — Client photo selection and file filtering',
    description: 'Create an album from Google Drive, let clients pick photos and add notes on their phone, then filter the matching RAW/JPEG files on your computer.',
    questions: ['Do clients need an account?', 'Where are the photos stored?', 'What if a client changes their mind?', 'Does file filtering upload my photos?'],
  },
  {
    path: '/vi', lang: 'vi', tag: 'vi-VN', title: 'Cho khách chọn ảnh online và lọc file RAW/JPEG — Zeno Studio',
    description: 'Zeno Studio giúp studio tạo album từ Google Drive, để khách chọn ảnh và ghi chú trên điện thoại, rồi xuất danh sách và lọc file RAW/JPEG trên máy.',
    questions: ['Khách có cần tạo tài khoản không?', 'Ảnh được lưu ở đâu?', 'Khách đổi ý thì sao?', 'Lọc file có tải ảnh lên máy chủ không?'],
  },
  {
    path: '/ja', lang: 'ja', tag: 'ja-JP', title: 'お客様の写真選びとRAW/JPEGの抽出をかんたんに — Zeno Studio',
    description: 'Google Driveからアルバムを作成。お客様はスマホで写真を選んでメモを添え、スタジオはパソコンで該当のRAW/JPEGを抽出できます。',
    questions: ['お客様はアカウントが必要ですか？', '写真はどこに保存されますか？', 'お客様が選び直したいときは？', 'ファイル照合で写真はアップロードされますか？'],
  },
]

for (const home of HOMES) {
  test(`search data of ${home.path} is in its language`, async ({ page, request, baseURL }) => {
    const origin = new URL(baseURL!).origin
    const html = await (await request.get(home.path)).text()
    const url = `${origin}${home.path}`
    const tags = head(html)
    const meta = (key: string, value: string) => attr(tags.find(tag => attr(tag, key) === value), 'content')

    expect(html).toMatch(new RegExp(`<html[^>]*\\slang="${home.lang}"`))
    expect(html.replaceAll('&#x2F;', '/')).toContain(`<title>${home.title}</title>`)
    expect(meta('name', 'description')).toBe(home.description)
    expect(meta('property', 'og:title')).toBe(home.title)
    expect(meta('property', 'og:description')).toBe(home.description)
    expect(meta('property', 'og:locale')).toBe(home.tag.replace('-', '_'))
    expect(attr(tags.find(tag => attr(tag, 'rel') === 'canonical'), 'href')).toBe(url)
    expect(tags.filter(tag => attr(tag, 'hreflang')).map(tag => [attr(tag, 'hreflang'), attr(tag, 'href')])).toEqual([
      ['en', `${origin}/`], ['vi', `${origin}/vi`], ['ja', `${origin}/ja`], ['x-default', `${origin}/`],
    ])

    const graph = jsonLd(html)
    expect(graph.filter(node => node.inLanguage).map(node => [node['@type'], node.inLanguage])).toEqual([['WebSite', home.tag], ['WebApplication', home.tag]])
    expect(graph.find(node => node['@type'] === 'WebApplication')!.description).toBe(home.description)
    expect(graph.find(node => node['@type'] === 'WebApplication')!.url).toBe(url)
    expect(graph.find(node => node['@type'] === 'WebSite')!.url).toBe(`${origin}/`)
    expect(graph.find(node => node['@type'] === 'FAQPage')!.mainEntity.map((item: { name: string }) => item.name)).toEqual(home.questions)

    await open(page, home.path)
    await expect(page.locator('#faq summary')).toContainText(home.questions)
    await expect(page.locator('#faq summary')).toHaveCount(4)
    expect(await page.locator('body').textContent()).not.toMatch(/\bhome\.[a-z]/i)
    // Only scripts may hold dictionary keys.
    expect(html.replace(/<script\b[\s\S]*?<\/script>/g, '')).not.toMatch(/\bhome\.[a-zA-Z]/)
  })
}

test('the Japanese answer about changing picks claims no more than the other languages', async ({ request }) => {
  const faq = jsonLd(await (await request.get('/ja')).text()).find(node => node['@type'] === 'FAQPage')!
  expect(faq.mainEntity[2].acceptedAnswer.text).toBe('スタジオが確定するまで、選択とメモは変更できます。')
})

test('the other public pages have translated search data', async ({ request }) => {
  for (const [path, title] of [
    ['/create', 'Create an album — Zeno Studio'],
    ['/ja/create', 'かんたんアルバム作成 — Zeno Studio'],
    ['/ja/tools/file-filter', 'RAW/JPEG写真ファイルの照合 — Zeno Studio'],
  ] as const) {
    expect((await (await request.get(path)).text()).replaceAll('&#x2F;', '/'), path).toContain(`<title>${title}</title>`)
  }
})

test('search data follows a language change on the page', async ({ page }) => {
  await open(page, '/')
  await page.getByRole('contentinfo').getByRole('button', { name: 'Language: English' }).click()
  await page.getByRole('menuitemradio', { name: '日本語' }).click()
  await expect(page).toHaveTitle(HOMES[2]!.title)
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', HOMES[2]!.description)
  await expect.poll(async () => JSON.parse(await page.locator('script[type="application/ld+json"]').textContent() ?? '{}')['@graph'][1].inLanguage).toBe('ja-JP')
})

test('llms.txt follows the default language', async ({ request }) => {
  const body = await (await request.get('/llms.txt')).text()
  for (const text of ['## Main pages', '## How it works', '### Do clients need an account?', HOMES[0]!.title, 'Công ty TNHH Zeno Corporation']) {
    expect(body).toContain(text)
  }
  expect(body).not.toMatch(/Trang chính|\{\w+\}|home\./)
})

test('the homepage header follows the design', async ({ page, isMobile }) => { test.skip(isMobile, 'Desktop only: the nav is hidden on a phone')
  await open(page, '/ja')
  const nav = page.getByRole('banner').getByRole('navigation', { name: 'メインナビゲーション' })
  await expect(nav.getByRole('link')).toHaveText(['使い方', 'ファイル照合', 'よくある質問'])
  await expect(nav.getByRole('link', { name: 'ファイル照合' })).toHaveAttribute('href', '/ja/tools/file-filter')
  for (const name of ['使い方', 'よくある質問']) {
    const hash = await nav.getByRole('link', { name }).getAttribute('href')
    await expect(page.locator(`[id="${hash!.split('#')[1]}"]`)).toHaveCount(1)
  }
  await expect(page.getByRole('banner').getByRole('link', { name: 'ログイン' })).toHaveAttribute('href', '/studio')
  // The switch comes before signing in, as in the design.
  expect(await page.getByRole('banner').locator('a:visible, button:visible').evaluateAll(items => items.map(item => item.textContent!.trim()).filter(Boolean).slice(-2))).toEqual(['日本語', 'ログイン'])

  await page.setViewportSize({ width: 390, height: 844 })
  await expect(nav).toBeHidden()
  await page.goto('/ja/create')
  await expect(page.getByRole('banner').getByRole('navigation')).toHaveCount(0)
  await expect(page.getByRole('banner').getByRole('link', { name: 'スタジオへ' })).toBeVisible()
})

for (const [path, language] of [['/', 'English'], ['/vi', 'Vietnamese'], ['/ja', 'Japanese']] as const) {
  test(`the ${language} homepage fits from 320 to 1440px`, async ({ page }) => {
    await open(page, path)
    await page.evaluate(() => document.fonts.ready)
    for (const width of [320, 360, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      // Sizes are read at rest, not part way through an entrance.
      await page.evaluate(() => Promise.allSettled(document.getAnimations().map(animation => animation.finished)))
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `overflow at ${width}px`).toBeLessThanOrEqual(0)
      const problems = await page.evaluate(() => {
        const name = (element: Element) => `${element.tagName} ${element.getAttribute('aria-label') ?? element.textContent!.trim().slice(0, 40)}`
        const shown = (element: Element) => (element as HTMLElement).checkVisibility()
        const clipped = [...document.querySelectorAll('h1, h2, h3')].filter(shown).filter((element) => {
          const box = element.getBoundingClientRect()
          return box.width > 1 && (element.scrollWidth > element.clientWidth + 1 || box.left < 0 || box.right > document.documentElement.clientWidth)
        }).map(element => `clipped: ${name(element)}`)
        // Layout height: a heart popping in the demo is drawn smaller for a moment.
        const small = [...document.querySelectorAll('button')].filter(shown)
          .filter(element => (element as HTMLElement).offsetHeight < 44).map(element => `small: ${name(element)}`)
        return [...clipped, ...small]
      })
      expect(problems, `at ${width}px`).toEqual([])
    }
  })
}
