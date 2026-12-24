import { expect, test, type Page, type Route } from '@playwright/test'

const albumId = '11111111-1111-4111-8111-111111111111'
const photoId = '22222222-2222-4222-8222-222222222222'
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000" />'
const lineIos = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.0.0'
const vietnamese = /[àáâãèéêìíòóôõùúýăđĩũơư\u1EA0-\u1EF9]/iu

const languages = [
  { language: 'en', browser: 'en-US', select: 'Select A.jpg', picked: '1 of 5 chosen', open: 'Open photo A.jpg', chosen: 'Selected', note: 'What should we retouch?', chip: 'Brighten', saved: 'Note saved', close: 'Close photo', download: 'Download', sheet: 'Download originals', prepare: 'Prepare 1 photo', part: 'Download part 1', line: 'Open in default browser' },
  { language: 'vi', browser: 'vi-VN', select: 'Chọn A.jpg', picked: '1/5 ảnh đã chọn', open: 'Mở ảnh A.jpg', chosen: 'Đã chọn', note: 'Bạn muốn chỉnh gì?', chip: 'Làm sáng', saved: 'Đã lưu ghi chú', close: 'Đóng ảnh', download: 'Tải xuống', sheet: 'Tải ảnh gốc', prepare: 'Chuẩn bị tải 1 ảnh', part: 'Tải phần 1', line: 'Mở bằng trình duyệt mặc định' },
  { language: 'ja', browser: 'ja-JP', select: 'A.jpgを選ぶ', picked: '1 / 5枚', open: '写真A.jpgを開く', chosen: '選択中', note: 'どこを直しますか？', chip: '明るく', saved: 'メモを保存しました', close: '写真を閉じる', download: 'ダウンロード', sheet: '元の写真をダウンロード', prepare: '1枚のダウンロードを準備', part: 'パート1をダウンロード', line: 'デフォルトのブラウザで開く' },
]

const json = (route: Route, body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })

async function mockAlbum(page: Page, limitReached = false) {
  let selected = false
  let note = { body: '', version: 0 }
  await page.route('https://drive.google.com/thumbnail**', route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg }))
  await page.route(url => url.pathname.startsWith('/api/'), route => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    if (path.endsWith('/access')) return json(route, { album: {
      id: albumId, title: 'Mai & Quang', status: 'PUBLISHED', currentCycle: 1, expiresAt: '2030-01-01T00:00:00Z', joined: true, canJoin: false,
      settings: { limitKind: 'maximum', limitMin: null, limitMax: 5 },
      download: { canSingle: true, canSelected: true, canAll: true, reason: null, selectedSource: 'live', selectedCount: selected ? 1 : 0 },
    } })
    if (path.endsWith('/photos')) return json(route, { items: [{ id: photoId, sourceFileId: 'drive', filename: 'A.jpg', width: 800, height: 1000, status: 'READY', sortOrder: 0, selected: false }], nextCursor: null, total: 1, selectedCount: 0 })
    if (path.endsWith('/selection')) return json(route, { version: 0, selectedPhotoIds: selected ? [photoId] : [] })
    if (path.includes('/selection/')) {
      if (limitReached) return json(route, { status: 'limit_reached', cycle: 1, changed: false, version: 0, selected: false, count: 5 })
      selected = true
      return json(route, { status: 'saved', cycle: 1, changed: true, version: 1, selected: true, count: 1 })
    }
    if (path.endsWith('/notes')) return json(route, { notes: [] })
    if (path.includes('/notes/')) {
      if (request.method() === 'GET') return json(route, note)
      note = { body: (request.postDataJSON() as { text: string }).text, version: note.version + 1 }
      return json(route, { status: 'saved', cycle: 1, changed: true, ...note })
    }
    if (path.endsWith('/download/plan')) return json(route, { kind: 'basket', cycle: 1, totalFiles: 1, totalBytes: 1572864, unavailable: [], parts: [{ index: 0, format: 'zip', filename: 'album-001.zip', count: 1, byteLength: 1572864, photoIds: [photoId], ticket: 'zip', fileTickets: [] }] })
    return json(route, null)
  })
}

/** Everything a customer can read or hear: text, accessible names, hints. */
async function expectTranslated(page: Page, language: string) {
  const text = await page.evaluate(() => [
    document.title,
    document.body.innerText,
    ...[...document.querySelectorAll('[aria-label], [title], [placeholder], [alt]')]
      .flatMap(element => ['aria-label', 'title', 'placeholder', 'alt'].map(name => element.getAttribute(name) ?? '')),
  ].join('\n'))
  expect(text).not.toContain('gallery.')
  if (language !== 'vi') expect(text.split('\n').filter(line => vietnamese.test(line))).toEqual([])
}

for (const copy of languages) {
  test.describe(`gallery in ${copy.language}`, () => {
    test.use({ locale: copy.browser })

    test('selecting, writing a note and preparing a download', async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem('zeno-gallery-layout', 'grid'))
      await mockAlbum(page)
      await page.goto(`/album/${albumId}`)
      await expect(page.locator('html')).toHaveAttribute('lang', copy.language)
      await page.getByRole('button', { name: copy.select, exact: true }).click()
      await expect(page.getByText(copy.picked)).toBeVisible()
      await expectTranslated(page, copy.language)

      await page.getByRole('button', { name: copy.open, exact: true }).click()
      const viewer = page.getByRole('dialog', { name: 'A.jpg' })
      await expect(viewer.getByRole('button', { name: copy.chosen, exact: true })).toHaveAttribute('aria-pressed', 'true')
      await page.getByLabel(copy.note).fill('Brighter')
      await expect(page.getByRole('status').filter({ hasText: copy.saved })).toBeVisible()
      await expectTranslated(page, copy.language)

      await page.getByRole('button', { name: copy.close, exact: true }).click()
      await page.getByRole('button', { name: copy.download, exact: true }).click()
      await expect(page.getByRole('dialog', { name: copy.sheet })).toBeVisible()
      await page.getByRole('button', { name: copy.prepare, exact: true }).click()
      await expect(page.getByRole('button', { name: copy.part, exact: true })).toBeVisible()
      await expectTranslated(page, copy.language)
    })

    test('a LINE user reads how to leave the app', async ({ page }) => {
      await page.addInitScript(agent => Object.defineProperty(navigator, 'userAgent', { configurable: true, get: () => agent }), lineIos)
      await mockAlbum(page)
      await page.goto(`/album/${albumId}`)
      await expect(page.locator('html')).toHaveAttribute('lang', copy.language)
      await expect(page.getByText(copy.line)).toBeVisible()
      await expect(page.getByText('LINE', { exact: false })).toBeVisible()
      await expectTranslated(page, copy.language)
    })
  })
}

for (const copy of languages) {
  test.describe(`note suggestions in ${copy.language}`, () => {
    test.use({ locale: copy.browser })

    test('are written in that language and stay as typed after it changes', async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem('zeno-gallery-layout', 'grid'))
      await mockAlbum(page)
      await page.goto(`/album/${albumId}`)
      await page.getByRole('button', { name: copy.select, exact: true }).click()
      await page.getByRole('button', { name: copy.open, exact: true }).click()
      await page.getByRole('button', { name: copy.chip, exact: true }).click()
      await expect(page.getByLabel(copy.note)).toHaveValue(copy.chip)
      await expect(page.getByRole('status').filter({ hasText: copy.saved })).toBeVisible()
      await expectTranslated(page, copy.language)
      await page.getByRole('button', { name: copy.close, exact: true }).click()

      const next = copy.language === 'ja' ? { option: 'English', index: 0 } : { option: '日本語', index: 2 }
      await page.getByRole('banner').getByRole('button', { name: /^(Language|Ngôn ngữ|言語): / }).click()
      await page.getByRole('menuitemradio', { name: next.option }).click()
      const other = languages[next.index]!
      await page.getByRole('button', { name: other.open, exact: true }).click()
      await expect(page.getByLabel(other.note)).toHaveValue(copy.chip)
    })
  })
}

test.describe('a message already on screen', () => {
  test.use({ locale: 'en-US' })

  test('follows the language switch', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('zeno-gallery-layout', 'grid'))
    await mockAlbum(page, true)
    await page.goto(`/album/${albumId}`)
    await page.getByRole('button', { name: 'Select A.jpg', exact: true }).click()
    await expect(page.getByRole('status').filter({ hasText: 'All 5 chosen. Remove one to add another.' })).toBeVisible()
    await page.getByRole('banner').getByRole('button', { name: 'Language: English' }).click()
    await page.getByRole('menuitemradio', { name: '日本語' }).click()
    await expect(page.getByRole('status').filter({ hasText: '5枚すべて選びました' })).toBeVisible()
  })
})

const many = (index: number) => `33333333-3333-4333-8333-${String(index).padStart(12, '0')}`
const file = (index: number) => `IMG_20261224_wedding_ceremony_${String(index).padStart(3, '0')}.jpg`

/** An album long enough to scroll, with the first photos already chosen. */
async function mockLongAlbum(page: Page, chosen: number[], notes: Record<number, string> = {}) {
  const selected = new Set(chosen.map(many))
  const bodies = new Map(Object.entries(notes).map(([index, body]) => [many(Number(index)), { body, version: 1 }]))
  const server = { bodies, notePuts: 0 }
  const photos = () => Array.from({ length: 30 }, (_, index) => ({ id: many(index), sourceFileId: `drive-${index}`, filename: file(index), width: 800, height: 1000, status: 'READY', sortOrder: index, selected: selected.has(many(index)) }))
  await page.route('https://drive.google.com/thumbnail**', route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg }))
  await page.route(url => url.pathname.startsWith('/api/'), route => {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname
    if (path.endsWith('/access')) return json(route, { album: {
      id: albumId, title: 'Nguyễn Thị Phương Mai & Trần Minh Quang', status: 'PUBLISHED', currentCycle: 1, expiresAt: '2030-01-01T00:00:00Z', joined: true, canJoin: false,
      settings: { limitKind: 'exact', limitMin: null, limitMax: 40 },
      download: { canSingle: true, canSelected: true, canAll: true, reason: null, selectedSource: 'live', selectedCount: selected.size },
    } })
    if (path.endsWith('/photos')) {
      const items = url.searchParams.get('filter') === 'selected' ? photos().filter(photo => photo.selected) : photos()
      return json(route, { items, nextCursor: null, total: 30, selectedCount: selected.size })
    }
    if (path.endsWith('/selection')) return json(route, { version: 0, selectedPhotoIds: [...selected] })
    if (path.includes('/selection/')) {
      const id = path.split('/').at(-1)!
      if ((request.postDataJSON() as { selected: boolean }).selected) selected.add(id)
      else selected.delete(id)
      return json(route, { status: 'saved', cycle: 1, changed: true, version: 1, selected: selected.has(id), count: selected.size })
    }
    if (path.endsWith('/notes')) return json(route, { notes: [...bodies].map(([photoId, note]) => ({ photoId, body: note.body })) })
    if (path.includes('/notes/')) {
      const id = path.split('/').at(-1)!
      const note = bodies.get(id) ?? { body: '', version: 0 }
      if (request.method() === 'GET') return json(route, note)
      server.notePuts++
      const saved = { body: (request.postDataJSON() as { text: string }).text, version: note.version + 1 }
      bodies.set(id, saved)
      return json(route, { status: 'saved', cycle: 1, changed: true, ...saved })
    }
    return json(route, null)
  })
  return server
}

test.describe('changing the language while typing', () => {
  test.use({ locale: 'en-US', viewport: { width: 390, height: 844 } })

  test('keeps the text, the caret, the photo, the picks and the place on the wall', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('zeno-gallery-layout', 'grid'))
    const server = await mockLongAlbum(page, [0, 6])
    await page.goto(`/album/${albumId}`)
    await expect(page.getByRole('button', { name: `Open photo ${file(0)}`, exact: true })).toBeVisible()
    await page.evaluate(() => window.scrollTo(0, 700))
    await page.getByRole('button', { name: `Open photo ${file(6)}`, exact: true }).click()
    const scrolled = await page.evaluate(() => window.scrollY)
    await page.getByRole('button', { name: 'Add a note' }).click()
    const field = page.locator('#focus-note')
    await field.click()
    await field.pressSequentially('Brighten our faces')
    await field.evaluate((element: HTMLTextAreaElement) => element.setSelectionRange(8, 8))
    // The switch is under the open photo, so the change is made as the switch makes it.
    await page.evaluate(async () => {
      const app = (document.querySelector('#__nuxt') as unknown as { __vue_app__: { $nuxt: { $appLocale: { load(next: string): Promise<void>; activate(next: string): void } } } }).__vue_app__.$nuxt
      await app.$appLocale.load('ja')
      // The choice is stored as the switch stores it: closing the photo navigates, which reads it again.
      document.cookie = 'zeno_lang_client=ja; Path=/'
      app.$appLocale.activate('ja')
    })
    await expect(page.locator('html')).toHaveAttribute('lang', 'ja')
    await expect(page.getByLabel('どこを直しますか？')).toBeFocused()
    await expect(field).toHaveValue('Brighten our faces')
    expect(await field.evaluate((element: HTMLTextAreaElement) => [element.selectionStart, element.selectionEnd])).toEqual([8, 8])
    await expect(page.getByRole('dialog', { name: file(6) })).toBeVisible()
    await expect(page.getByRole('dialog').getByRole('button', { name: '選択中', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('status').filter({ hasText: 'メモを保存しました' })).toBeVisible()
    expect([...server.bodies.values()]).toEqual([{ body: 'Brighten our faces', version: 1 }])
    expect(server.notePuts).toBe(1)
    await page.getByRole('button', { name: 'メモを閉じる' }).click()
    await page.getByRole('button', { name: '写真を閉じる' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(await page.evaluate(() => window.scrollY)).toBe(scrolled)
    await expect(page.getByRole('region', { name: '選んだ写真の状況' })).toContainText('2 / 40枚')
  })
})

/** What sticks out to the side: the page, a scrolling box, or a control. The filmstrip scrolls sideways by design. */
const sticksOut = (page: Page) => page.evaluate(() => {
  const name = (element: Element) => `${element.tagName} ${element.textContent?.trim().slice(0, 40)}`
  const strip = (element: Element) => {
    const group = element.closest('[role="group"]')
    return !!group && getComputedStyle(group).overflowX === 'auto'
  }
  const found = [...document.querySelectorAll('body *')].filter(element => {
    if (strip(element) || element.closest('.sr-only')) return false
    if (element.clientWidth && ['auto', 'scroll'].includes(getComputedStyle(element).overflowX) && element.scrollWidth > element.clientWidth + 1) return true
    if (!element.matches('button, a, h1, h2, h3, p, strong, textarea, li, img')) return false
    const box = element.getBoundingClientRect()
    return box.width > 0 && (box.right > window.innerWidth + 0.5 || box.left < -0.5)
  }).map(name)
  if (document.documentElement.scrollWidth > window.innerWidth) found.push('the page')
  return found
})

for (const copy of [
  { language: 'en', browser: 'en-US', review: 'Review', open: (name: string) => `Open photo ${name}`, close: 'Close photo', tell: 'Tell the studio you’re done', back: 'All photos', heart: (name: string) => `Select ${name}`, download: 'Download' },
  { language: 'vi', browser: 'vi-VN', review: 'Xem lại', open: (name: string) => `Mở ảnh ${name}`, close: 'Đóng ảnh', tell: 'Báo studio là tôi đã chọn xong', back: 'Tất cả ảnh', heart: (name: string) => `Chọn ${name}`, download: 'Tải xuống' },
  { language: 'ja', browser: 'ja-JP', review: '確認する', open: (name: string) => `写真${name}を開く`, close: '写真を閉じる', tell: 'スタジオに完了を知らせる', back: 'すべて', heart: (name: string) => `${name}を選ぶ`, download: 'ダウンロード' },
]) {
  test.describe(`the ${copy.language} gallery on narrow and wide screens`, () => {
    test.use({ locale: copy.browser })

    test('nothing sticks out on the wall, viewer, picks or finish sheet', async ({ page }) => {
      await mockLongAlbum(page, [0, 1, 2], { 1: 'Please-brighten-the-faces-of-everyone-standing-behind-us-in-this-one-without-any-space-at-all' })
      await page.goto(`/album/${albumId}`)
      await expect(page.getByRole('button', { name: copy.open(file(0)), exact: true })).toBeVisible()
      for (const width of [320, 360, 390, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 800 })
        await expect.poll(() => sticksOut(page), `wall ${width}`).toEqual([])
        await page.getByRole('button', { name: copy.open(file(0)), exact: true }).click()
        await expect(page.getByRole('dialog', { name: file(0) })).toBeVisible()
        await expect.poll(() => sticksOut(page), `viewer ${width}`).toEqual([])
        await page.getByRole('button', { name: copy.close, exact: true }).click()
        await expect(page.getByRole('dialog')).toHaveCount(0)
        await page.getByRole('button', { name: copy.review, exact: true }).click()
        await expect(page.getByRole('button', { name: copy.tell, exact: true })).toBeVisible()
        await expect.poll(() => sticksOut(page), `picks ${width}`).toEqual([])
        await page.getByRole('button', { name: copy.tell, exact: true }).click()
        await expect(page.getByRole('dialog')).toBeVisible()
        await expect.poll(() => sticksOut(page), `finish ${width}`).toEqual([])
        await page.keyboard.press('Escape')
        await expect(page.getByRole('dialog')).toHaveCount(0)
        // The wall under the picks has a tab of the same name.
        await page.locator('section[aria-labelledby="picks-heading"]').getByRole('button', { name: copy.back, exact: true }).click()
        await expect(page.getByRole('button', { name: copy.tell, exact: true })).toHaveCount(0)
      }
    })

    for (const viewport of [{ width: 320, height: 568 }, { width: 568, height: 320 }]) {
      test(`the dock covers neither the last photo nor the download button at ${viewport.width}×${viewport.height} with large text`, async ({ page }) => {
        await page.setViewportSize(viewport)
        await mockLongAlbum(page, [0, 1, 2])
        await page.goto(`/album/${albumId}`)
        const dock = page.getByRole('region').filter({ has: page.getByRole('button', { name: copy.review, exact: true }) })
        await expect(dock).toBeVisible()
        await page.evaluate(() => { document.documentElement.style.fontSize = '24px' })
        const download = page.getByRole('button', { name: copy.download, exact: true })
        await expect(download).toBeInViewport({ ratio: 1 })
        expect((await download.boundingBox())!.y + (await download.boundingBox())!.height).toBeLessThanOrEqual((await dock.boundingBox())!.y)
        const heart = page.getByRole('button', { name: copy.heart(file(29)), exact: true })
        await expect.poll(async () => {
          await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
          return await heart.count()
        }).toBe(1)
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
        const last = (await heart.boundingBox())!
        expect(last.y + last.height).toBeLessThanOrEqual((await dock.boundingBox())!.y)
      })
    }
  })
}
