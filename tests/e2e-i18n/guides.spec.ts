import { expect, test, type Page } from '@playwright/test'
import { CONTENT_PAGES } from '../../shared/content-pages'
import { LOCALES, localePath, type Locale } from '../../shared/i18n/locale'
import { pageContent } from '../support/page-content'

type NuxtRoot = Element & { __vue_app__?: { $nuxt: { isHydrating: boolean } } }

const GUIDES = CONTENT_PAGES.filter(page => page.kind === 'guide')
const MESSAGE_GUIDE = '/guides/ask-clients-to-pick-photos'
const at = (path: string, locale: Locale) => localePath(path, locale, LOCALES)
const main = (html: string) => html.match(/<main[\s\S]*<\/main>/)![0]
const hrefs = (html: string) => [...html.matchAll(/<a\b[^>]*\shref="([^"]+)"/g)].map(match => match[1]!)

async function open(page: Page, path: string) {
  await page.route(url => url.pathname.startsWith('/api/'), route => route.fulfill({ status: 200, contentType: 'application/json', body: 'null' }))
  await page.goto(path)
  await page.waitForFunction(() => (document.querySelector('#__nuxt') as NuxtRoot | null)?.__vue_app__?.$nuxt.isHydrating === false)
}

for (const locale of LOCALES) {
  test(`the ${locale} index lists every guide in order and the footer leads to it`, async ({ request }) => {
    const html = await (await request.get(at('/guides', locale))).text()
    expect(hrefs(main(html)).filter(href => /\/guides\//.test(href))).toEqual(GUIDES.map(({ path }) => at(path, locale)))
    for (const { path } of GUIDES) expect(html).toContain(pageContent(path, locale).meta.description)
    const footer = (await (await request.get(at('/create', locale))).text()).match(/<footer[\s\S]*<\/footer>/)![0]
    expect(hrefs(footer)).toContain(at('/guides', locale))
  })

  test(`every internal link of the ${locale} content pages works and stays in the language`, async ({ request }) => {
    const found = new Set<string>()
    for (const { path } of [...CONTENT_PAGES, { path: '/tools/file-filter' }]) {
      const links = hrefs(await (await request.get(at(path, locale))).text()).filter(href => href.startsWith('/'))
      for (const href of links) {
        found.add(href)
        if (href !== '/studio') expect(href, `${href} on ${path}`).toBe(at(href, locale))
      }
    }
    for (const href of found) expect((await request.get(href, { maxRedirects: 0 })).status(), href).toBe(200)
  })
}

const messageOf = (locale: Locale) => {
  const block = pageContent(MESSAGE_GUIDE, locale).body.sections.flatMap(section => section.blocks).find(item => item.type === 'message')
  return (block as { text: string }).text
}

test('the sample message can be copied', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text: string) => { (window as Window & { copied?: string }).copied = text } } }))
  await open(page, at(MESSAGE_GUIDE, 'ja'))
  await page.getByRole('main').getByRole('button', { name: 'メッセージをコピー' }).click()
  await expect(page.getByRole('main').getByRole('status')).toHaveText('メッセージをコピーしました。')
  expect(await page.evaluate(() => (window as Window & { copied?: string }).copied)).toBe(messageOf('ja'))
})

test('a refused copy selects the sample message instead', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw new DOMException('denied', 'NotAllowedError') } } }))
  await open(page, MESSAGE_GUIDE)
  await page.getByRole('main').getByRole('button', { name: 'Copy message' }).click()
  await expect(page.getByRole('main').getByRole('status')).toHaveText('Couldn’t copy. The message is selected, so copy it by hand.')
  expect((await page.evaluate(() => getSelection()!.toString())).trim()).toBe(messageOf('en'))
})

test('the comparison table scrolls in its own box on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await open(page, at('/guides/google-drive-vs-selection-album', 'ja'))
  const table = page.getByRole('main').getByRole('region').filter({ has: page.getByRole('table') }).last()
  await expect(table).toHaveAccessibleName(/\S/)
  await table.focus()
  await expect(table).toBeFocused()
  // WebKit drops a key pressed while the page is still jumping to the focused table, so press again as a person would.
  await expect.poll(async () => {
    await page.keyboard.press('ArrowRight')
    return table.evaluate(element => element.scrollLeft)
  }).toBeGreaterThan(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
})
