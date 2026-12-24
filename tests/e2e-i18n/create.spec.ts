import { expect, test, type Page } from '@playwright/test'

const albumId = '22222222-2222-4222-8222-222222222222'
const adminToken = 'a'.repeat(43)
const customerToken = 'b'.repeat(43)
const folderLink = 'https://drive.google.com/drive/folders/folder123'
const created = { id: albumId, status: 'PUBLISHED', photoCount: 1, adminToken, customerToken }

const COPY = {
  en: {
    heading: 'Create an album', name: 'Album name', link: 'Google Drive folder link', max: 'Most photos to pick',
    unlimited: 'No limit', duration: 'Album duration', days30: '30 days', submit: 'Create and publish album',
    busy: 'Checking Drive and creating the album…', retry: 'Try again', result: 'New album links',
    adminHeading: 'Keep this link for yourself', customerHeading: 'Send this to your client',
    ready: 'Mai & Quang is ready', message: 'Message to your client', messageLanguage: 'Message language',
    noAccess: 'Couldn\'t read the Drive folder.', step: 'Under General access, choose “Anyone with the link”.',
    guide: 'How to share a Drive folder',
  },
  vi: {
    heading: 'Tạo album nhanh', name: 'Tên album', link: 'Link folder Drive', max: 'Tối đa ảnh chọn',
    unlimited: 'Không giới hạn', duration: 'Hạn album', days30: '30 ngày', submit: 'Tạo và xuất bản album',
    busy: 'Đang kiểm tra Drive và tạo album…', retry: 'Thử lại', result: 'Link album vừa tạo',
    adminHeading: 'Giữ link này cho riêng bạn', customerHeading: 'Gửi cho khách',
    ready: 'Mai & Quang đã sẵn sàng', message: 'Lời nhắn gửi khách', messageLanguage: 'Ngôn ngữ lời nhắn',
    noAccess: 'Không đọc được thư mục Drive.', step: 'Ở mục “Quyền truy cập chung”, chọn “Bất kỳ ai có đường liên kết”.',
    guide: 'Hướng dẫn chia sẻ folder Drive',
  },
  ja: {
    heading: 'かんたんアルバム作成', name: 'アルバム名', link: 'Google Driveフォルダーのリンク', max: '選べる枚数の上限',
    unlimited: '無制限', duration: '公開期間', days30: '30日間', submit: 'アルバムを作成して公開',
    busy: 'Driveを確認してアルバムを作成中…', retry: 'もう一度試す', result: '作成したアルバムのリンク',
    adminHeading: 'このリンクはご自身で保管', customerHeading: 'お客様に送る',
    ready: '「Mai & Quang」の準備ができました', message: 'お客様へのメッセージ', messageLanguage: 'メッセージの言語',
    noAccess: 'Driveのフォルダーを読み込めません。', step: '「一般的なアクセス」で「リンクを知っている全員」を選びます。',
    guide: 'Driveフォルダーの共有方法',
  },
} as const

type Language = keyof typeof COPY
const LABELS = { en: 'English', vi: 'Tiếng Việt', ja: '日本語' } as const
const PATHS = { en: '/create', vi: '/vi/create', ja: '/ja/create' } as const

async function open(page: Page, language: Language) {
  await page.goto(PATHS[language])
  await expect(page.getByRole('button', { name: COPY[language].submit })).toBeEnabled()
}

// The footer switch is on screen at every width.
async function choose(page: Page, language: Language) {
  await page.getByRole('contentinfo').getByRole('button', { name: /^(Language|Ngôn ngữ|言語): / }).click()
  await page.getByRole('menuitemradio', { name: LABELS[language] }).click()
  await expect(page.locator('html')).toHaveAttribute('lang', language)
}

const field = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true })
const pageWidth = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth)

/** Answers creation after `release`, and counts the requests. */
async function holdCreation(page: Page) {
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  const bodies: unknown[] = []
  await page.route('**/api/guest/albums', async route => {
    bodies.push(route.request().postDataJSON())
    await held
    await route.fulfill({ json: created })
  })
  return { bodies, release }
}

async function fillForm(page: Page, language: Language) {
  const copy = COPY[language]
  await field(page, copy.name).fill('Mai & Quang')
  await field(page, copy.link).fill(folderLink)
  await page.getByRole('checkbox', { name: copy.unlimited }).uncheck()
  await page.getByRole('spinbutton', { name: copy.max }).fill('12')
  await page.getByRole('combobox', { name: copy.duration }).click()
  await page.getByRole('option', { name: copy.days30 }).click()
}

async function expectForm(page: Page, language: Language) {
  const copy = COPY[language]
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(copy.heading)
  await expect(field(page, copy.name)).toHaveValue('Mai & Quang')
  await expect(field(page, copy.link)).toHaveValue(folderLink)
  await expect(page.getByRole('checkbox', { name: copy.unlimited })).not.toBeChecked()
  await expect(page.getByRole('spinbutton', { name: copy.max })).toHaveValue('12')
  await expect(page.getByRole('combobox', { name: copy.duration })).toContainText(copy.days30)
}

async function expectResult(page: Page, language: Language) {
  const copy = COPY[language]
  const result = page.getByRole('region', { name: copy.result })
  await expect(result.getByRole('heading', { level: 2 })).toHaveText([copy.adminHeading, copy.customerHeading])
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(copy.ready)
  await expect(result.locator(`a[href$="/guest/albums/${albumId}#admin-${adminToken}"]`).first()).toBeVisible()
  await expect(field(page, copy.message)).toHaveValue(new RegExp(`/album/${albumId}\\?token=${customerToken}$`))
}

test('changing the language with the form half filled keeps every field', async ({ page }) => {
  const creation = await holdCreation(page)
  creation.release()
  await open(page, 'en')
  await fillForm(page, 'en')
  for (const language of ['ja', 'vi', 'en'] as const) {
    await choose(page, language)
    await expectForm(page, language)
  }
  expect(creation.bodies).toHaveLength(0)
  await page.getByRole('button', { name: COPY.en.submit }).click()
  await expectResult(page, 'en')
  expect(creation.bodies).toEqual([{ title: 'Mai & Quang', folderUrl: folderLink, expiresInDays: 30, limit: { kind: 'maximum', count: 12 } }])
})

test('changing the language during creation creates one album', async ({ page }) => {
  const creation = await holdCreation(page)
  await open(page, 'en')
  await fillForm(page, 'en')
  await page.getByRole('button', { name: COPY.en.submit }).click()
  await expect.poll(() => creation.bodies.length).toBe(1)
  await choose(page, 'ja')
  await expectForm(page, 'ja')
  await expect(page.getByRole('button', { name: COPY.ja.busy })).toBeDisabled()
  creation.release()
  await expectResult(page, 'ja')
  expect(creation.bodies).toHaveLength(1)
})

test('changing the language on the result screen keeps the links', async ({ page }) => {
  const creation = await holdCreation(page)
  creation.release()
  await open(page, 'en')
  await fillForm(page, 'en')
  await page.getByRole('button', { name: COPY.en.submit }).click()
  await expectResult(page, 'en')
  for (const language of ['ja', 'vi', 'en'] as const) {
    await choose(page, language)
    await expectResult(page, language)
    await expect(page.getByRole('button', { name: COPY[language].submit })).toHaveCount(0)
  }
  expect(creation.bodies).toHaveLength(1)
})

test('a shown Drive error follows the language and keeps the form', async ({ page }) => {
  await page.route('**/api/guest/albums', route => route.fulfill({ status: 422, json: { data: { code: 'drive.noAccess' } } }))
  await open(page, 'en')
  await fillForm(page, 'en')
  await page.getByRole('button', { name: COPY.en.submit }).click()
  for (const language of ['en', 'ja', 'vi'] as const) {
    if (language !== 'en') await choose(page, language)
    const alert = page.getByRole('alert')
    await expect(alert).toContainText(COPY[language].noAccess)
    await expect(alert.getByRole('listitem').nth(1)).toHaveText(COPY[language].step)
    await expect(field(page, COPY[language].link)).toHaveAttribute('aria-invalid', 'true')
    await expect(page.getByRole('button', { name: COPY[language].retry })).toBeEnabled()
    await expectForm(page, language)
  }
})

const inviteStart = { en: /^“Mai & Quang” is ready\./, vi: /^Album "Mai & Quang" đã sẵn sàng\./, ja: /^「Mai & Quang」の写真の準備ができました/ } as const

async function chooseMessageLanguage(page: Page, pageLanguage: Language, language: Language) {
  await page.getByRole('combobox', { name: COPY[pageLanguage].messageLanguage }).click()
  await page.getByRole('option', { name: LABELS[language] }).click()
}

async function createInEnglish(page: Page) {
  const creation = await holdCreation(page)
  creation.release()
  await open(page, 'en')
  await fillForm(page, 'en')
  await page.getByRole('button', { name: COPY.en.submit }).click()
}

test('the message language is chosen apart from the page language', async ({ page }) => {
  await createInEnglish(page)
  const message = page.locator('textarea')
  await expect(message).toHaveValue(inviteStart.en)
  // Until a language is chosen for the message, it follows the page.
  await choose(page, 'vi')
  await expect(message).toHaveValue(inviteStart.vi)
  await chooseMessageLanguage(page, 'vi', 'ja')
  await expect(message).toHaveValue(inviteStart.ja)
  await expect(message).toHaveValue(/LINE/)
  await expect(page.locator('html')).toHaveAttribute('lang', 'vi')
  await choose(page, 'en')
  await expect(message).toHaveValue(inviteStart.ja)
  await expect(message).toHaveValue(new RegExp(`\\n\\nhttp://127\\.0\\.0\\.1:43627/album/${albumId}\\?token=${customerToken}$`))
})

test('an edited message survives a change of page language', async ({ page }) => {
  await createInEnglish(page)
  const message = page.locator('textarea')
  await message.fill('See you soon')
  await choose(page, 'ja')
  await expect(message).toHaveValue('See you soon')
  // Choosing a message language asks for that wording again.
  await chooseMessageLanguage(page, 'ja', 'en')
  await expect(message).toHaveValue(inviteStart.en)
})

const ADMIN = {
  en: { title: 'Manage album — Zeno Studio', heading: 'Your album', newLink: 'Create a new client link', claim: 'Add album to my account', save: 'Save the admin link', customer: 'Send this to your client' },
  ja: { title: 'アルバム管理 — Zeno Studio', heading: 'あなたのアルバム', newLink: '新しいお客様用リンクを発行', claim: 'アルバムをアカウントに追加', save: '管理用リンクを保存', customer: 'お客様に送る' },
} as const

for (const language of ['en', 'ja'] as const) {
  test(`the guest admin page above the workspace is in ${language} and fits 320 px`, async ({ page, context }) => {
    const copy = ADMIN[language]
    await context.addCookies([{ name: 'zeno_lang_studio', value: language, url: 'http://127.0.0.1:43627' }])
    await page.setViewportSize({ width: 320, height: 640 })
    await page.route(`**/api/guest/albums/${albumId}/access`, route => route.fulfill({ json: {} }))
    await page.route(`**/api/guest/albums/${albumId}`, route => route.fulfill({ json: { id: albumId, title: 'Mai & Quang', status: 'PUBLISHED', expiresAt: '2030-01-01T00:00:00Z', canFinalize: true, hasResults: false, settings: { limitKind: 'unlimited', limitMin: null, limitMax: null }, photoCount: 0, selectedCount: 0 } }))
    await page.route(`**/api/guest/albums/${albumId}/photos?*`, route => route.fulfill({ json: { items: [], nextCursor: null, total: 0, selectedCount: 0 } }))
    await page.route(`**/api/guest/albums/${albumId}/share`, route => route.fulfill({ json: { customerToken } }))
    await page.goto(`/guest/albums/${albumId}#admin-${adminToken}`)
    await expect(page.getByRole('heading', { level: 1, name: copy.heading })).toBeVisible()
    await expect(page.getByRole('button', { name: copy.claim })).toBeVisible()
    await page.getByRole('button', { name: copy.newLink }).click()
    await expect(page.getByRole('heading', { level: 2, name: copy.save })).toBeVisible()
    await expect(page.getByRole('heading', { level: 2, name: copy.customer })).toBeVisible()
    await expect(page.locator('textarea')).toHaveValue(inviteStart[language])
    await expect(page).toHaveTitle(copy.title)
    await expect.poll(() => pageWidth(page)).toBeLessThanOrEqual(320)
  })
}

for (const language of ['en', 'vi', 'ja'] as const) {
  test(`fits 320 px in ${language}: form, guide, Drive error and result`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    let fail = true
    await page.route('**/api/guest/albums', route => fail
      ? route.fulfill({ status: 422, json: { data: { code: 'drive.noAccess' } } })
      : route.fulfill({ json: created }))
    await open(page, language)
    await page.getByText(COPY[language].guide).filter({ visible: true }).click()
    expect(await pageWidth(page)).toBeLessThanOrEqual(320)
    await fillForm(page, language)
    await page.getByRole('button', { name: COPY[language].submit }).click()
    await expect(page.getByRole('alert')).toContainText(COPY[language].noAccess)
    expect(await pageWidth(page)).toBeLessThanOrEqual(320)
    fail = false
    await page.getByRole('button', { name: COPY[language].retry }).click()
    await expectResult(page, language)
    expect(await pageWidth(page)).toBeLessThanOrEqual(320)
    expect(await page.locator('main').innerText()).not.toMatch(/\bcreate\.|\berrors\./)
  })
}

const HOME = {
  en: { path: '/' },
  vi: { path: '/vi' },
  ja: { path: '/ja' },
} as const

for (const language of ['en', 'vi', 'ja'] as const) {
  test(`a link pasted on the ${language} homepage reaches the create form and no address`, async ({ page }) => {
    const seen: string[] = []
    page.on('request', request => seen.push(`${request.url()} ${request.postData() ?? ''}`))
    page.on('framenavigated', frame => seen.push(frame.url()))
    await page.goto(HOME[language].path)
    const hero = page.locator('section[aria-labelledby="hero-title"]')
    const submit = hero.locator('button[type="submit"]')
    await expect(submit).toBeEnabled()
    await hero.locator('input[type="url"]').fill(folderLink)
    await submit.click()
    await expect(page).toHaveURL(new RegExp(`${PATHS[language]}$`))
    await expect(page.getByLabel(COPY[language].link)).toHaveValue(folderLink)
    expect(seen.join('\n')).not.toContain('folder123')
  })
}

for (const language of ['en', 'ja'] as const) {
  test(`the ${language} hero fits a 320 px screen`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    await page.goto(HOME[language].path)
    await expect(page.locator('section[aria-labelledby="hero-title"] button[type="submit"]')).toBeEnabled()
    await page.evaluate(() => Promise.allSettled(document.getAnimations().map(animation => animation.finished)))
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
    const headline = (await page.getByRole('heading', { level: 1 }).boundingBox())!
    expect(headline.x + headline.width).toBeLessThanOrEqual(320)
  })
}
