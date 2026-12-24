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
    adminHeading: '1. Save your private admin link', customerHeading: '2. Send the link to your client',
    noAccess: 'Couldn\'t read the Drive folder.', step: 'Under General access, choose “Anyone with the link”.',
    guide: 'How to share a Drive folder',
  },
  vi: {
    heading: 'Tạo album nhanh', name: 'Tên album', link: 'Link folder Drive', max: 'Tối đa ảnh chọn',
    unlimited: 'Không giới hạn', duration: 'Hạn album', days30: '30 ngày', submit: 'Tạo và xuất bản album',
    busy: 'Đang kiểm tra Drive và tạo album…', retry: 'Thử lại', result: 'Link album vừa tạo',
    adminHeading: '1. Lưu link quản trị bí mật', customerHeading: '2. Gửi link cho khách',
    noAccess: 'Không đọc được thư mục Drive.', step: 'Ở mục “Quyền truy cập chung”, chọn “Bất kỳ ai có đường liên kết”.',
    guide: 'Hướng dẫn chia sẻ folder Drive',
  },
  ja: {
    heading: 'かんたんアルバム作成', name: 'アルバム名', link: 'Google Driveフォルダーのリンク', max: '選べる枚数の上限',
    unlimited: '無制限', duration: '公開期間', days30: '30日間', submit: 'アルバムを作成して公開',
    busy: 'Driveを確認してアルバムを作成中…', retry: 'もう一度試す', result: '作成したアルバムのリンク',
    adminHeading: '1. 管理用の秘密リンクを保存', customerHeading: '2. お客様にリンクを送る',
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
  await page.getByRole('contentinfo').getByRole('combobox', { name: /^(Language|Ngôn ngữ|言語)$/ }).click()
  await page.getByRole('option', { name: LABELS[language] }).click()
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
  await expect(result).toContainText('Mai & Quang')
  await expect(result.locator(`a[href$="/guest/albums/${albumId}#admin-${adminToken}"]`).first()).toBeVisible()
  await expect(result.locator(`a[href$="/album/${albumId}?token=${customerToken}"]`)).toBeVisible()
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
