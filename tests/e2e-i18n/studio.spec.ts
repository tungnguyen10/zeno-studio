import { expect, test, type Page, type Route } from '@playwright/test'
import shareMessages from '../../i18n/share-messages.json' with { type: 'json' }

const studioId = '22222222-2222-4222-8222-222222222222'
const inDays = (days: number) => new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString()
const json = (route: Route, body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })

const base = { selectedCount: 0, selectionLimit: null, limitKind: 'unlimited', limitMin: null, noteCount: 0, previewPhotos: [], latestVersionNumber: null, archivedAt: null, photoCount: 20 }
const albums = [
  { ...base, id: 'a1', title: 'Mai', status: 'PUBLISHED', expiresAt: inDays(2), selectedCount: 45, selectionLimit: 50, limitKind: 'maximum', noteCount: 1 },
  { ...base, id: 'a2', title: 'Bin', status: 'PUBLISHED', expiresAt: inDays(16), selectedCount: 4, selectionLimit: 20, limitKind: 'maximum' },
  { ...base, id: 'a3', title: 'Lan', status: 'DRAFT', expiresAt: inDays(30) },
  { ...base, id: 'a4', title: 'Vy', status: 'FINALIZED', expiresAt: inDays(20) },
]

const languages = [
  { browser: 'en-US', headline: '1 album is ready to finalize', tabs: ['Overview', 'Ready to finalize 1', 'Expiring soon 1', 'All albums 4'], finalize: 'Finalize 45 photos', remind: 'Remind', copy: 'Copy client link', note: '1 photo has notes', nav: 'Members', row: 'Publish' },
  { browser: 'vi-VN', headline: '1 album sẵn sàng để chốt', tabs: ['Tổng quan', 'Sẵn sàng chốt 1', 'Sắp hết hạn 1', 'Tất cả album 4'], finalize: 'Chốt 45 ảnh', remind: 'Nhắc khách', copy: 'Sao chép link khách', note: '1 ảnh có ghi chú', nav: 'Thành viên', row: 'Xuất bản' },
  { browser: 'ja-JP', headline: '確定できるアルバムが1件あります', tabs: ['概要', '確定できる 1', '期限間近 1', 'すべてのアルバム 4'], finalize: '45枚を確定', remind: 'リマインド', copy: 'お客様用リンクをコピー', note: '1枚にメモがあります', nav: 'メンバー', row: '公開する' },
]

const hydrated = (page: Page) => page.waitForFunction(() =>
  (document.querySelector('#__nuxt') as (Element & { __vue_app__?: { $nuxt: { isHydrating: boolean } } }) | null)?.__vue_app__?.$nuxt.isHydrating === false)

for (const language of languages) {
  test.describe(`studio overview in ${language.browser}`, () => {
    test.use({ locale: language.browser })

    test('speaks one language', async ({ page }) => {
      await page.route(url => url.pathname.startsWith('/api/'), route => {
        const path = new URL(route.request().url()).pathname
        if (path === '/api/auth/get-session') return json(route, { user: { id: 'u', name: 'Owner', email: 'owner@example.com', emailVerified: true }, session: { id: 's', userId: 'u' } })
        if (path === '/api/studio') return json(route, { studios: [{ id: studioId, name: 'Zed', role: 'owner' }] })
        if (path.endsWith('/albums')) return json(route, { albums })
        return json(route, { isAdmin: false })
      })
      await page.goto('/studio')
      await hydrated(page)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(language.headline)
      await expect(page.getByRole('button', { name: language.tabs[0]!, exact: true }).locator('xpath=ancestor::nav').getByRole('button')).toHaveText(language.tabs)
      await expect(page.getByRole('link', { name: language.finalize })).toBeVisible()
      await expect(page.getByRole('button', { name: language.remind })).toBeVisible()
      await expect(page.getByRole('button', { name: language.copy }).first()).toBeVisible()
      await expect(page.getByRole('button', { name: language.row, exact: true })).toBeVisible()
      await expect(page.getByText(language.note)).toBeVisible()
      await expect(page.getByRole('link', { name: language.nav })).toBeVisible()
      if (language.browser !== 'vi-VN') {
        const text = await page.locator('header, main').allInnerTexts()
        expect(text.join(' ')).not.toMatch(/[ăđơư\u1EA0-\u1EF9]/iu)
      }

      for (const width of [320, 390, 1440]) {
        await page.setViewportSize({ width, height: 800 })
        expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${width}px`).toBeLessThanOrEqual(0)
      }
    })
  })
}

const albumPages = [
  { browser: 'en-US', first: 'Create your first album', count: '45 of 50 photos chosen', notes: '1 photo has retouching notes', tabs: ["Client's picks 45", 'With notes 1', 'All 60'], finalize: 'Finalize 45 photos', share: 'Share with your client', note: 'Note on 1.jpg', menu: 'More actions', back: '← Albums', download: 'Original download permissions', folder: 'Drive folder link', create: 'Create draft album', drive: "We can't open this folder" },
  { browser: 'vi-VN', first: 'Tạo album đầu tiên', count: '45 trên 50 ảnh đã chọn', notes: '1 ảnh có ghi chú chỉnh sửa', tabs: ['Khách đã chọn 45', 'Có ghi chú 1', 'Tất cả 60'], finalize: 'Chốt 45 ảnh', share: 'Chia sẻ với khách', note: 'Ghi chú của 1.jpg', menu: 'Thao tác khác', back: '← Album', download: 'Quyền tải ảnh gốc', folder: 'Link folder Drive', create: 'Tạo album nháp', drive: 'Không mở được folder này' },
  { browser: 'ja-JP', first: '最初のアルバムを作成', count: '45 枚を選択（上限50枚）', notes: '1枚に補正メモがあります', tabs: ['お客様の選択 45', 'メモあり 1', 'すべて 60'], finalize: '45枚を確定', share: 'お客様と共有', note: '1.jpgのメモ', menu: 'その他の操作', back: '← アルバム', download: 'オリジナルのダウンロード権限', folder: 'ドライブのフォルダリンク', create: '下書きを作成', drive: 'このフォルダを開けません' },
]

// Vietnamese that files owned by other PRs still hard-code. Take an entry out when its file is translated:
// anything not listed here fails the test.
const UNTRANSLATED: Record<string, string[]> = {
  'app/lib/gallery-layout.ts': ['Hàng đều', 'Lưới', 'So le', 'Danh sách'],
  'app/components/album/GalleryLayoutSwitch.vue': ['Kiểu hiển thị'],
  'app/components/album/PhotoTile.vue': ['Không tải được ảnh 1.jpg', 'Không tải được ảnh'],
  // A language names itself.
  'shared/i18n/locale.ts': ['Tiếng Việt'],
}

/** Every string on the page, shown or not, with the known exceptions removed, that still reads as Vietnamese. */
async function vietnameseLeft(page: Page) {
  const strings = await page.evaluate(() => {
    const found: string[] = []
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.parentElement?.closest('script, style, noscript')) found.push(node.textContent ?? '')
    }
    for (const name of ['aria-label', 'aria-description', 'title', 'alt', 'placeholder']) {
      for (const element of document.body.querySelectorAll(`[${name}]`)) found.push(element.getAttribute(name)!)
    }
    return found.map(text => text.replace(/\s+/g, ' ').trim()).filter(Boolean)
  })
  const known = new Set(Object.values(UNTRANSLATED).flat())
  return strings.filter(text => !known.has(text) && /[àáâãèéêìíòóôõùúýăđĩũơư\u1EA0-\u1EF9]/iu.test(text))
}

for (const language of albumPages) {
  test.describe(`studio album page in ${language.browser}`, () => {
    test.use({ locale: language.browser })

    test('speaks one language, as do its dialogs', async ({ page }) => {
      const id = 'a1'
      await page.route(url => url.pathname.startsWith('/api/'), route => {
        const path = new URL(route.request().url()).pathname
        if (path === '/api/auth/get-session') return json(route, { user: { id: 'u', name: 'Owner', email: 'owner@example.com', emailVerified: true }, session: { id: 's', userId: 'u' } })
        if (path === '/api/studio') return json(route, { studios: [{ id: studioId, name: 'Zed', role: 'owner' }] })
        if (path.endsWith(`/albums/${id}`)) return json(route, {
          id, title: 'Mai', status: 'PUBLISHED', currentCycle: 1, expiresAt: inDays(2), canFinalize: true, hasResults: false, previousCount: 0,
          settings: { limitKind: 'maximum', limitMin: null, limitMax: 50 }, photoCount: 60, selectedCount: 45, noteCount: 1,
          canEditDownloadSettings: true, downloadSettings: { enabled: false, allowSingle: true, allowSelected: true, allowAll: false, availableWhen: 'anytime' },
        })
        if (path.endsWith('/photos')) return json(route, { items: [{ id: 'p1', sourceFileId: 'f1', filename: '1.jpg', width: 800, height: 1000, sortOrder: 0, selected: true, previouslyFinalized: false, note: 'Crop' }], nextCursor: null, total: 60, selectedCount: 45 })
        if (path.endsWith('/albums')) return route.request().method() === 'POST'
          ? route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ data: { code: 'drive.noAccess' } }) })
          : json(route, { albums: [] })
        return json(route, { isAdmin: false })
      })
      await page.route('https://drive.google.com/thumbnail**', route => route.abort())
      await page.goto(`/studio/albums/${id}?studio=${studioId}`)
      await hydrated(page)
      await expect(page.getByRole('complementary')).toContainText(language.count)
      await expect(page.getByRole('complementary')).toContainText(language.notes)
      await expect(page.getByRole('button', { name: language.finalize })).toBeVisible()
      await expect(page.getByRole('heading', { name: language.share })).toBeVisible()
      await expect(page.getByRole('button', { name: language.tabs[0]!, exact: true }).locator('xpath=ancestor::nav').getByRole('button')).toHaveText(language.tabs)
      await expect(page.getByRole('button', { name: language.note })).toBeVisible()
      await expect(page.getByRole('link', { name: language.back, exact: true })).toBeVisible()
      for (const width of [320, 390, 1440]) {
        await page.setViewportSize({ width, height: 800 })
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), { message: `${width}px` }).toBeLessThanOrEqual(0)
      }
      const foreign = language.browser !== 'vi-VN'
      if (foreign) await expect.poll(() => vietnameseLeft(page)).toEqual([])
      await page.getByRole('button', { name: language.note }).click()
      if (foreign) expect(await vietnameseLeft(page)).toEqual([])
      await page.keyboard.press('Escape')
      await page.getByRole('button', { name: language.menu }).click()
      if (foreign) expect(await vietnameseLeft(page)).toEqual([])
      await page.getByRole('button', { name: language.download }).click()
      await expect(page.getByRole('dialog', { name: language.download })).toBeVisible()
      if (foreign) expect(await vietnameseLeft(page)).toEqual([])

      await page.goto('/studio')
      await hydrated(page)
      await page.getByRole('button', { name: language.first }).click()
      const dialog = page.getByRole('dialog')
      await dialog.locator('input[name="album-title"]').fill('Mai')
      await dialog.getByLabel(language.folder).fill('https://drive.google.com/drive/folders/folder123')
      await dialog.getByRole('button', { name: language.create }).click()
      await expect(dialog.getByRole('alert')).toContainText(language.drive)
      if (foreign) expect(await vietnameseLeft(page)).toEqual([])
    })
  })
}

for (const [browser, names, greeting] of [
  ['en-US', { panel: 'Link and QR code', copy: 'Copy link with a message' }, 'en'],
  ['ja-JP', { panel: 'リンクとQRコード', copy: 'メッセージ付きでリンクをコピー' }, 'ja'],
] as const) {
  test.describe(`client message from the studio in ${browser}`, () => {
    test.use({ locale: browser })

    test('is written in the language on screen', async ({ page }) => {
      await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => { Object.assign(window, { copied: text }) } } }))
      await page.route(url => url.pathname.startsWith('/api/'), route => {
        const path = new URL(route.request().url()).pathname
        if (path === '/api/auth/get-session') return json(route, { user: { id: 'u', name: 'Owner', email: 'owner@example.com', emailVerified: true }, session: { id: 's', userId: 'u' } })
        if (path === '/api/studio') return json(route, { studios: [{ id: studioId, name: 'Zed', role: 'owner' }] })
        if (path.endsWith('/albums')) return json(route, { albums: [albums[3]] })
        if (path.endsWith('/share')) return json(route, { customerToken: 'a'.repeat(43) })
        return json(route, { isAdmin: false })
      })
      await page.goto('/studio?view=all')
      await hydrated(page)
      await page.getByRole('button', { name: new RegExp(names.panel) }).first().click()
      await page.getByRole('dialog').getByRole('button', { name: names.copy }).click()
      const template = (shareMessages as Record<string, { invite: string }>)[greeting]!.invite
      const link = `${new URL(page.url()).origin}/album/a4?token=${'a'.repeat(43)}`
      await expect.poll(() => page.evaluate(() => (window as unknown as { copied?: string }).copied))
        .toBe(template.replace('{title}', 'Vy').replace('{link}', link))
    })
  })
}
