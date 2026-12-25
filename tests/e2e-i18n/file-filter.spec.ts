import { expect, test, type Page } from '@playwright/test'
import en from '../../i18n/locales/en/filter.json' with { type: 'json' }
import ja from '../../i18n/locales/ja/filter.json' with { type: 'json' }
import vi from '../../i18n/locales/vi/filter.json' with { type: 'json' }
import { pageContent } from '../support/page-content'

const copy = { en, vi, ja }
type Language = keyof typeof copy
const LABELS: Record<Language, string> = { en: 'English', vi: 'Tiếng Việt', ja: '日本語' }
const PATHS: Record<Language, string> = { en: '/tools/file-filter', vi: '/vi/tools/file-filter', ja: '/ja/tools/file-filter' }
const vietnamese = /[àáâãèéêìíòóôõùúýăđĩũơư\u1EA0-\u1EF9]/iu
const fill = (text: string, params: Record<string, string | number>) => Object.entries(params).reduce((out, [key, value]) => out.replace(`{${key}}`, String(value)), text.split(' | ').at(-1)!)

type NuxtRoot = Element & { __vue_app__?: { $nuxt: { isHydrating: boolean } } }

// D.CR3 is already at the destination; B is in two folders so one row needs a choice.
async function mockFolders(page: Page) {
  await page.addInitScript(() => {
    const file = (name: string) => ({ kind: 'file', name, getFile: async () => new File(['raw'], name) })
    const stored = new Map<string, Uint8Array[]>([['D.CR3', []]])
    const destination = {
      kind: 'directory', name: 'SELECTED',
      async *entries() { for (const key of stored.keys()) yield [key, file(key)] },
      async isSameEntry() { return false },
      async getFileHandle(name: string, options?: { create?: boolean }) {
        if (!options?.create) {
          if (stored.has(name)) return {}
          throw new DOMException('raw browser words', 'NotFoundError')
        }
        if (name === 'E.CR3') throw new DOMException('raw browser words', 'QuotaExceededError')
        stored.set(name, [])
        return { createWritable: async () => new WritableStream<Uint8Array>({ write(chunk) { stored.get(name)!.push(chunk) } }), getFile: async () => new File(stored.get(name)!, name) }
      },
    }
    const folder = (name: string, files: string[]) => ({ kind: 'directory', name, async *entries() { for (const item of files) yield [item, file(item)] } })
    const source = {
      kind: 'directory', name: 'Source',
      async isSameEntry(other: unknown) { return other === this },
      async getDirectoryHandle(name: string) {
        if (name === 'SELECTED') return destination
        throw new DOMException('raw browser words', 'NotFoundError')
      },
      async *entries() {
        for (const name of ['A.CR3', 'D.CR3', 'E.CR3']) yield [name, file(name)]
        yield ['set-1', folder('set-1', ['B.CR3'])]
        yield ['set-2', folder('set-2', ['B.CR3'])]
      },
    }
    Object.defineProperty(window, 'showDirectoryPicker', { configurable: true, value: async () => source })
  })
}

async function open(page: Page, language: Language) {
  await page.route(url => url.pathname.startsWith('/api/'), route => route.fulfill({ status: 200, contentType: 'application/json', body: 'null' }))
  await page.goto(PATHS[language])
  await page.waitForFunction(() => (document.querySelector('#__nuxt') as NuxtRoot | null)?.__vue_app__?.$nuxt.isHydrating === false)
}

async function choose(page: Page, language: Language) {
  await page.getByRole('banner').getByRole('button', { name: /^(Language|Ngôn ngữ|言語): / }).click()
  await page.getByRole('menuitemradio', { name: LABELS[language] }).click()
  await expect(page.locator('html')).toHaveAttribute('lang', language)
}

/** No raw key or browser words, no Vietnamese outside vi, nothing wider than the window. */
async function expectClean(page: Page, language: Language) {
  const main = page.locator('main')
  const strings = await main.evaluate(element => [element.textContent ?? '', ...[...element.querySelectorAll('[aria-label], [placeholder], [title]')]
    .flatMap(node => ['aria-label', 'placeholder', 'title'].map(name => node.getAttribute(name) ?? ''))])
  const text = strings.join('\n')
  expect(text).not.toMatch(/\b(filter|common)\.[a-z]+[A-Za-z.]*[a-z]/)
  expect(text).not.toContain('raw browser words')
  if (language !== 'vi') expect(strings.filter(line => vietnamese.test(line))).toEqual([])
  const size = page.viewportSize()!
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: size.height })
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${width}px`).toBeLessThanOrEqual(0)
  }
  await page.setViewportSize(size)
}

const actionButton = (page: Page, language: Language) => page.getByRole('button', { name: fill(copy[language].action.copy, { count: 4 }) })

for (const language of ['en', 'vi', 'ja'] as const) {
  test(`filters and copies in ${language}`, async ({ page, browserName }) => {
    const text = copy[language]
    await mockFolders(page)
    await open(page, language)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.page.title)
    if (browserName === 'webkit') {
      // WebKit has no folder picker of its own; without the fake one the page says so.
      await page.addInitScript(() => Object.defineProperty(window, 'showDirectoryPicker', { configurable: true, value: undefined }))
      await open(page, language)
      await expect(page.getByText(text.panel.unsupported)).toBeVisible()
      await expectClean(page, language)
      return
    }
    await page.getByLabel(text.panel.names.label).fill('A.JPG\nB.JPG\nC.JPG\nD.JPG\nE.JPG')
    await page.getByRole('button', { name: text.source.choose, exact: true }).click()
    await expect(page.getByRole('heading', { name: text.preview.title })).toBeVisible()
    await expect(page.getByText(fill(text.message.scanned, { count: 7 }))).toBeVisible()
    await page.getByRole('combobox', { name: 'B.JPG' }).click()
    await page.getByRole('option', { name: 'set-1/B.CR3' }).click()
    // The file already there is skipped, not a conflict that blocks the copy.
    await page.getByRole('button', { name: new RegExp(`^${text.preview.filters.all} `) }).click()
    await expect(page.getByText(`D.CR3: ${text.conflict.exists}`)).toBeVisible()
    const button = page.getByRole('button', { name: fill(text.action.copySkipping, { count: 4, missing: 1 }) })
    await expect(button).toBeEnabled()
    await expectClean(page, language)
    await button.click()
    await expect(page.getByText(fill(text.message.copied, { copied: 2, skipped: 1, failed: 1 }))).toBeVisible()
    await expectClean(page, language)
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: text.panel.downloadReport }).click()])
    const report = await (await import('node:fs/promises')).readFile((await download.path())!, 'utf8')
    expect(report).toContain('original_filename,matched_source,output_path,status,reason')
    expect(report).toContain(`D.JPG,D.CR3,D.CR3,skipped,${text.code.copy.exists}`)
    expect(report).toContain(`E.JPG,E.CR3,E.CR3,failed,${text.code.browser.diskFull}`)
    expect(report).not.toContain('raw browser words')
  })
}

test('changing the language in the preview keeps the names, scan and choices', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'No folder picker.')
  await mockFolders(page)
  await open(page, 'en')
  await page.getByLabel(en.panel.names.label).fill('A.JPG\nB.JPG\nD.JPG\nE.JPG')
  await page.getByRole('button', { name: en.source.choose, exact: true }).click()
  await page.getByRole('combobox', { name: 'B.JPG' }).click()
  await page.getByRole('option', { name: 'set-1/B.CR3' }).click()
  await expect(actionButton(page, 'en')).toBeEnabled()
  for (const language of ['ja', 'vi', 'en'] as const) {
    await choose(page, language)
    const text = copy[language]
    await expect(page.getByLabel(text.panel.names.label)).toHaveValue('A.JPG\nB.JPG\nD.JPG\nE.JPG')
    await expect(page.getByText(fill(text.message.scanned, { count: 7 }))).toBeVisible()
    await expect(page.getByText(`D.CR3: ${text.conflict.exists}`)).toBeVisible()
    await expect(actionButton(page, language)).toBeEnabled()
  }
})

test.describe('on a phone', () => {
  // A Vietnamese browser on the English page is offered Vietnamese, under the header on this page.
  test.use({ viewport: { width: 390, height: 740 }, locale: 'vi-VN' })

  test('the language suggestion leaves the action bar usable', async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'No folder picker.')
    await mockFolders(page)
    await open(page, 'en')
    await page.getByLabel(en.panel.names.label).fill('A.JPG\nD.JPG\nE.JPG')
    await page.getByRole('button', { name: en.source.choose, exact: true }).click()
    const button = page.getByRole('button', { name: fill(en.action.copy, { count: 3 }) })
    await expect(button).toBeEnabled()
    await expect(page.getByRole('complementary', { name: /tiếng Việt/i })).toBeVisible()
    await page.evaluate(() => window.scrollTo(0, 0))
    const covered = await button.evaluate(element => {
      const box = element.getBoundingClientRect()
      return !element.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))
    })
    expect(covered).toBe(false)
  })

  test('the language menu opens above the suggestion', async ({ page }) => {
    await open(page, 'en')
    await expect(page.getByRole('complementary', { name: /tiếng Việt/i })).toBeVisible()
    await page.getByRole('banner').getByRole('button', { name: /^(Language|Ngôn ngữ|言語): / }).click()
    const items = page.getByRole('menuitemradio')
    await expect(items).toHaveCount(3)
    await page.evaluate(() => Promise.allSettled(document.getAnimations().map(animation => animation.finished)))
    expect(await items.evaluateAll(elements => elements.filter(element => {
      const box = element.getBoundingClientRect()
      return !element.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))
    }).map(element => element.textContent!.trim()))).toEqual([])
  })
})

for (const language of ['en', 'vi', 'ja'] as const) {
  test(`explains the tool below it in ${language}`, async ({ page, request }) => {
    const { body } = pageContent('/tools/file-filter', language)
    const html = await (await request.get(PATHS[language])).text()
    const graph = JSON.parse(html.match(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/)![1]!)['@graph']
    expect(graph.map((node: { '@type': string }) => node['@type'])).toEqual(['WebApplication'])
    expect(html.replace(/<script\b[\s\S]*?<\/script>/g, '')).toContain(body.sections[0]!.title)
    expect(html.match(/<h1\b/g)).toHaveLength(1)

    await open(page, language)
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      const tool = (await page.getByLabel(copy[language].panel.names.label).boundingBox())!
      const text = (await page.getByRole('heading', { name: body.sections[0]!.title }).boundingBox())!
      expect(text.y, `${width}px`).toBeGreaterThan(tool.y + tool.height)
    }
  })
}

test('the copy bar does not cover the text below it', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'WebKit has no folder picker')
  await mockFolders(page)
  await open(page, 'en')
  await page.getByLabel(en.panel.names.label).fill('A.JPG')
  await page.getByRole('button', { name: en.source.choose, exact: true }).click()
  const button = page.getByRole('button', { name: fill(en.action.copy, { count: 1 }).replace('files', 'file') })
  await expect(button).toBeVisible()
  const { sections } = pageContent('/tools/file-filter', 'en').body
  const heading = page.getByRole('heading', { name: sections.at(-1)!.title })
  await heading.evaluate(element => element.scrollIntoView({ block: 'end' }))
  const covered = await heading.evaluate((element) => {
    const box = element.getBoundingClientRect()
    const top = document.elementFromPoint(box.left + 4, box.top + box.height / 2)
    return !element.contains(top) && top !== element
  })
  expect(covered).toBe(false)
})

test('changing the language keeps the typed names and changes the text below', async ({ page }) => {
  await open(page, 'en')
  await page.getByLabel(en.panel.names.label).fill('A.JPG')
  await choose(page, 'ja')
  await expect(page.getByLabel(ja.panel.names.label)).toHaveValue('A.JPG')
  await expect(page.getByRole('heading', { name: pageContent('/tools/file-filter', 'ja').body.sections[0]!.title })).toBeVisible()
})
