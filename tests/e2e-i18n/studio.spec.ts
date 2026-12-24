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
  // The footer names the company as registered, in every language.
  return strings.filter(text => !known.has(text) && /[àáâãèéêìíòóôõùúýăđĩũơư\u1EA0-\u1EF9]/iu.test(text.replace('Công ty TNHH Zeno Corporation', '')))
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

const inviteToken = 'a'.repeat(43)
const signedIn = { user: { id: 'u', name: 'Owner', email: 'owner@example.com', emailVerified: true }, session: { id: 's', userId: 'u' } }

const fits = async (page: Page) => {
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 800 })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), { message: `${width}px` }).toBeLessThanOrEqual(0)
  }
}
const speaksOnly = async (page: Page, browser: string) => {
  if (browser !== 'vi-VN') await expect.poll(() => vietnameseLeft(page)).toEqual([])
}

const accounts = [
  {
    browser: 'en-US', heading: 'Welcome back', register: 'Create account', name: 'Studio name or your name', forgot: 'Forgot your password?', recover: 'Recover your password', send: 'Send link',
    resetSent: 'If this email exists, you will receive a password reset link.', wrong: 'Incorrect email or password.',
    reset: 'Reset your password', newPassword: 'New password', confirm: 'Confirm password', save: 'Save new password', mismatch: "The two passwords don't match.", done: 'Password updated', invalid: 'Invalid link',
    invite: 'Studio invitation', signIn: 'Sign in / create account', joined: 'You have joined Zed.', malformed: 'This invitation link is not valid.', resetTitle: 'Reset password — Zeno Studio', inviteTitle: 'Join a studio — Zeno Studio',
  },
  {
    browser: 'vi-VN', heading: 'Chào mừng trở lại', register: 'Tạo tài khoản', name: 'Tên studio hoặc tên của bạn', forgot: 'Quên mật khẩu?', recover: 'Lấy lại mật khẩu', send: 'Gửi liên kết',
    resetSent: 'Nếu email tồn tại, bạn sẽ nhận được liên kết đặt lại mật khẩu.', wrong: 'Email hoặc mật khẩu không đúng.',
    reset: 'Đặt lại mật khẩu', newPassword: 'Mật khẩu mới', confirm: 'Xác nhận mật khẩu', save: 'Lưu mật khẩu mới', mismatch: 'Hai mật khẩu chưa trùng nhau.', done: 'Mật khẩu đã được cập nhật', invalid: 'Liên kết không hợp lệ',
    invite: 'Lời mời vào studio', signIn: 'Đăng nhập / tạo tài khoản', joined: 'Bạn đã tham gia Zed.', malformed: 'Liên kết mời không hợp lệ.', resetTitle: 'Đặt lại mật khẩu — Zeno Studio', inviteTitle: 'Tham gia studio — Zeno Studio',
  },
  {
    browser: 'ja-JP', heading: 'おかえりなさい', register: 'アカウント作成', name: 'スタジオ名またはお名前', forgot: 'パスワードをお忘れですか？', recover: 'パスワードをお忘れの方', send: 'リンクを送信',
    resetSent: 'このメールアドレスが登録されている場合は、パスワード再設定用のリンクが届きます。', wrong: 'メールアドレスまたはパスワードが正しくありません。',
    reset: 'パスワードの再設定', newPassword: '新しいパスワード', confirm: 'パスワードの確認', save: '新しいパスワードを保存', mismatch: '2つのパスワードが一致しません。', done: 'パスワードを更新しました', invalid: '無効なリンクです',
    invite: 'スタジオへの招待', signIn: 'ログイン / アカウント作成', joined: 'Zedに参加しました。', malformed: '招待リンクが正しくありません。', resetTitle: 'パスワードの再設定 — Zeno Studio', inviteTitle: 'スタジオに参加 — Zeno Studio',
  },
]

for (const language of accounts) {
  test.describe(`accounts in ${language.browser}`, () => {
    test.use({ locale: language.browser })

    test('signs in, resets a password and accepts an invitation', async ({ page }) => {
      let session: unknown = null
      await page.route(url => url.pathname.startsWith('/api/'), route => {
        const path = new URL(route.request().url()).pathname
        if (path === '/api/auth/get-session') return json(route, session)
        // The server's own sentence must never reach the screen.
        if (path === '/api/auth/sign-in/email') return route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ code: 'INVALID_EMAIL_OR_PASSWORD', message: 'RAW SERVER TEXT' }) })
        if (path === '/api/studio/invitations/accept') return json(route, { studio: { name: 'Zed' } })
        return json(route, { status: true })
      })

      await page.goto('/studio')
      await hydrated(page)
      await expect(page.getByRole('heading', { name: language.heading })).toBeVisible()
      await page.locator('input[name="email"]').fill('owner@example.com')
      await page.locator('input[name="password"]').fill('wrong-password')
      await page.locator('form button[type="submit"]').click()
      await expect(page.getByRole('status').filter({ hasText: language.wrong })).toBeVisible()
      await expect(page.getByText('RAW SERVER TEXT')).toHaveCount(0)
      await speaksOnly(page, language.browser)
      await page.getByRole('button', { name: language.register, exact: true }).click()
      await expect(page.getByLabel(language.name)).toBeVisible()
      await speaksOnly(page, language.browser)
      await fits(page)
      await page.getByRole('button', { name: language.forgot }).click()
      await expect(page.getByRole('heading', { name: language.recover })).toBeVisible()
      await page.getByRole('button', { name: language.send }).click()
      await expect(page.getByRole('status').filter({ hasText: language.resetSent })).toBeVisible()
      await speaksOnly(page, language.browser)

      await page.goto('/studio/reset-password')
      await expect(page.getByRole('heading', { name: language.invalid })).toBeVisible()
      await speaksOnly(page, language.browser)
      await page.goto('/studio/reset-password?token=sample-token')
      await hydrated(page)
      await expect(page).toHaveTitle(language.resetTitle)
      await expect(page.getByRole('heading', { name: language.reset })).toBeVisible()
      await page.getByLabel(language.newPassword).fill('long-password-1')
      await page.getByLabel(language.confirm).fill('long-password-2')
      await page.getByRole('button', { name: language.save }).click()
      await expect(page.getByText(language.mismatch)).toBeVisible()
      await speaksOnly(page, language.browser)
      await fits(page)
      await page.getByLabel(language.confirm).fill('long-password-1')
      await page.getByRole('button', { name: language.save }).click()
      await expect(page.getByRole('heading', { name: language.done })).toBeVisible()
      await speaksOnly(page, language.browser)

      await page.goto('/studio/invite?token=invalid')
      await expect(page.getByRole('alert')).toHaveText(language.malformed)
      await speaksOnly(page, language.browser)
      await page.goto(`/studio/invite?token=${inviteToken}`)
      await expect(page).toHaveTitle(language.inviteTitle)
      await expect(page.getByRole('heading', { name: language.invite })).toBeVisible()
      await expect(page.getByRole('link', { name: language.signIn })).toBeVisible()
      await speaksOnly(page, language.browser)
      await fits(page)
      session = signedIn
      await page.reload()
      await expect(page.getByText(language.joined)).toBeVisible()
      await speaksOnly(page, language.browser)
    })
  })
}

const reports = [
  {
    browser: 'en-US', members: 'Studio members', invite: 'Invite someone', roles: 'Member · Expires 12/30/2026', remove: 'Remove', removeTitle: 'Remove this member?',
    analytics: 'Studio analytics', columns: ['Album', 'Status', 'Photos', 'Finalized', 'All notes', 'Opens'], status: 'Finalized', range: '7 days', bar: '10/27/2026: 1 action', updated: /Updated 10\/27\/26/,
    admin: 'All of Zeno Studio', shared: 'Client link copied or shared', users: '10/27/2026: 4 users',
  },
  {
    browser: 'vi-VN', members: 'Thành viên studio', invite: 'Mời người mới', roles: 'Thành viên · Hết hạn 30/12/2026', remove: 'Thu hồi', removeTitle: 'Thu hồi quyền thành viên?',
    analytics: 'Thống kê studio', columns: ['Album', 'Trạng thái', 'Ảnh', 'Ảnh chốt', 'Tổng ghi chú', 'Lượt mở'], status: 'Đã chốt', range: '7 ngày', bar: '27/10/2026: 1 thao tác', updated: /Cập nhật .*27\/10\/26/,
    admin: 'Thống kê toàn Zeno Studio', shared: 'Sao chép hoặc chia sẻ link khách', users: '27/10/2026: 4 người dùng',
  },
  {
    browser: 'ja-JP', members: 'スタジオのメンバー', invite: 'メンバーを招待', roles: 'メンバー · 有効期限 2026/12/30', remove: '削除', removeTitle: 'このメンバーを削除しますか？',
    analytics: 'スタジオの統計', columns: ['アルバム', '状態', '写真', '確定枚数', 'メモ総数', '閲覧'], status: '確定済み', range: '7日間', bar: '2026/10/27：操作1件', updated: /更新：2026\/10\/27/,
    admin: 'Zeno Studio全体の統計', shared: 'お客様用リンクのコピー・共有', users: '2026/10/27：ユーザー4人',
  },
]

// A full month, so the daily charts are wider than a phone.
const month = <T extends object>(last: T, empty: T) => Array.from({ length: 30 }, (_, index) => ({
  date: new Date(Date.UTC(2026, 8, 28 + index)).toISOString().slice(0, 10), ...(index === 29 ? last : empty),
}))

for (const language of reports) {
  test.describe(`members and analytics in ${language.browser}`, () => {
    test.use({ locale: language.browser, timezoneId: 'Asia/Ho_Chi_Minh' })

    test('speak one language', async ({ page }) => {
      await page.route(url => url.pathname.startsWith('/api/'), route => {
        const path = new URL(route.request().url()).pathname
        if (path === '/api/auth/get-session') return json(route, signedIn)
        if (path === '/api/studio') return json(route, { studios: [{ id: studioId, name: 'Zed', role: 'owner' }] })
        if (path.endsWith('/members')) return json(route, { members: [{ userId: 'u', email: 'owner@example.com', role: 'owner' }, { userId: 'u2', email: 'a-very-long-member-address-without-any-break@example.com', role: 'retoucher' }] })
        if (path.endsWith('/invitations')) return json(route, { invitations: [{ id: 'i1', email: 'new@example.com', role: 'member', expiresAt: '2026-12-30T03:00:00Z', acceptedAt: null, revokedAt: null }] })
        if (path === '/api/admin/analytics') return json(route, { report: {
          days: 30, asOf: '2026-10-27T03:00:00Z', timezone: 'Asia/Ho_Chi_Minh', activeUsers: 1200, pageViews: 34,
          trend: month({ activeUsers: 4, pageViews: 11 }, { activeUsers: 0, pageViews: 0 }), pages: [{ path: '/studio', views: 18 }], events: [{ name: 'album_shared', count: 3 }],
        } })
        if (path.endsWith('/analytics')) return json(route, { report: {
          days: 30, asOf: '2026-10-27T03:00:00Z', timezone: 'Asia/Ho_Chi_Minh',
          albumsCreated: 1, albumsPublished: 0, selectionFinalized: 0, albumsFinalized: 1, galleryOpens: 8, fileMatchRuns: 2, matchedCount: 30, missingCount: 1, ambiguousCount: 1,
          trend: month(
            { albumsCreated: 1, albumsPublished: 0, selectionFinalized: 0, galleryOpens: 8, fileMatchRuns: 2 },
            { albumsCreated: 0, albumsPublished: 0, selectionFinalized: 0, galleryOpens: 0, fileMatchRuns: 0 },
          ),
          albums: [{ id: 'a', title: 'Mai', status: 'FINALIZED', photoCount: 40, selectedCount: 30, noteCount: 4, galleryOpens: 8, latestVersion: 1 }],
        } })
        return json(route, { isAdmin: true })
      })

      await page.goto(`/studio/members?studio=${studioId}`)
      await hydrated(page)
      await expect(page).toHaveTitle(`${language.members} — Zeno Studio`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(language.members)
      await expect(page.getByRole('heading', { name: language.invite })).toBeVisible()
      await expect(page.getByText(language.roles)).toBeVisible()
      await speaksOnly(page, language.browser)
      await fits(page)
      await page.getByRole('button', { name: language.remove, exact: true }).click()
      await expect(page.getByRole('dialog', { name: language.removeTitle })).toBeVisible()
      await speaksOnly(page, language.browser)

      await page.goto(`/studio/analytics?studio=${studioId}`)
      await hydrated(page)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(language.analytics)
      await expect(page.getByRole('columnheader')).toHaveText(language.columns)
      await expect(page.getByRole('row').filter({ hasText: 'Mai' })).toContainText(language.status)
      await expect(page.getByRole('button', { name: language.range })).toBeVisible()
      await expect(page.getByText(language.bar)).toBeAttached()
      await expect(page.getByText(language.updated)).toBeVisible()
      await speaksOnly(page, language.browser)
      await fits(page)

      await page.goto('/admin/analytics')
      await hydrated(page)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(language.admin)
      await expect(page.getByRole('row').filter({ hasText: language.shared })).toContainText('3')
      await expect(page.getByText(language.users)).toBeAttached()
      await speaksOnly(page, language.browser)
      await fits(page)
    })
  })
}
