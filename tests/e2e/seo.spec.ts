import { expect, test } from '@playwright/test'
import { CONTENT_PAGES } from '../../shared/content-pages'
import { PUBLIC_PAGES } from '../../shared/site'

// Vietnamese alone is what production runs: these are the values search engines already hold.
const SEARCH_DATA = {
  '/': ['Cho khách chọn ảnh online và lọc file RAW/JPEG — Zeno Studio', 'Zeno Studio giúp studio tạo album từ Google Drive, để khách chọn ảnh và ghi chú trên điện thoại, rồi xuất danh sách và lọc file RAW/JPEG trên máy.'],
  '/create': ['Tạo album nhanh — Zeno Studio', 'Tạo album chọn ảnh từ folder Google Drive trong vài phút, không cần đăng nhập. Nhận link gửi khách và link quản trị riêng.'],
  '/studio': ['Không gian studio — Zeno Studio', 'Quản lý album, thành viên, lựa chọn của khách và các phiên bản đã chốt ở cùng một nơi.'],
  '/tools/file-filter': ['Lọc file ảnh RAW/JPEG trên máy — Zeno Studio', 'Dán danh sách tên ảnh khách đã chọn, tìm file RAW/JPEG trong thư mục trên máy và copy sang thư mục đích ngay trong trình duyệt.'],
} as const

function tag(html: string, name: string, value: string): string | undefined {
  return html.match(/<(?:meta|link)\b[^>]*>/g)?.find(item => item.includes(`${name}="${value}"`))
}

function attr(element: string | undefined, name: string): string | undefined {
  return element?.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1]
}

test('branded OG image is public and has the intended dimensions', async ({ request }) => {
  const response = await request.get('/images/og/zeno-studio.png')
  expect(response.ok()).toBe(true)
  expect(response.headers()['content-type']).toContain('image/png')
  const image = await response.body()
  expect(image.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
  expect(image.readUInt32BE(16)).toBe(1200)
  expect(image.readUInt32BE(20)).toBe(630)
  expect(image.length).toBeLessThanOrEqual(1_000_000)
})

test('robots.txt blocks private routes and links the sitemap', async ({ request, baseURL }) => {
  const response = await request.get('/robots.txt')
  expect(response.ok()).toBe(true)
  const body = await response.text()
  expect(body).toContain('Disallow: /album/')
  expect(body).toContain('Disallow: /guest/')
  expect(body).toContain(`Sitemap: ${new URL(baseURL!).origin}/sitemap.xml`)
})

test('sitemap lists exactly the public pages', async ({ request, baseURL }) => {
  const body = await (await request.get('/sitemap.xml')).text()
  const listedUrls = [...body.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1])
  const origin = new URL(baseURL!).origin
  expect(listedUrls).toEqual([...PUBLIC_PAGES.filter(page => page.sitemap !== false), ...CONTENT_PAGES].map(page => `${origin}${page.path}`))
})

test('llms.txt summarises the product', async ({ request }) => {
  const response = await request.get('/llms.txt')
  expect(response.ok()).toBe(true)
  const body = await response.text()
  expect(body).toMatch(/^# Zeno Studio\n\n> Tạo album, chọn ảnh và lọc file cho studio ảnh\. Zeno Studio giúp/)
  for (const [title, description] of Object.values(SEARCH_DATA)) expect(body).toContain(`${title}](`), expect(body).toContain(description)
  for (const text of ['Giao diện tiếng Việt', '1. Bắt đầu từ Google Drive: Dùng thư mục ảnh đã bật chia sẻ bằng liên kết.', '### Khách đổi ý thì sao?', '- Địa chỉ: 38A Phan Tây Hồ']) {
    expect(body).toContain(text)
  }
})

test('home page exposes canonical, social and structured data', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/$/)
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /Zeno Studio/)
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /^https?:\/\/.+\/images\/og\/zeno-studio\.png$/)
  const jsonLd = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent() ?? '{}')
  const types = jsonLd['@graph'].map((node: { '@type': string }) => node['@type'])
  expect(types).toEqual(expect.arrayContaining(['Organization', 'WebSite', 'WebApplication', 'FAQPage']))
  const node = (type: string) => jsonLd['@graph'].find((item: { '@type': string }) => item['@type'] === type)
  expect(node('WebSite').inLanguage).toBe('vi-VN')
  expect(node('WebApplication')).toMatchObject({ inLanguage: 'vi-VN', description: SEARCH_DATA['/'][1] })
  expect(node('WebApplication').featureList).toEqual([
    'Bắt đầu từ Google Drive: Dùng thư mục ảnh đã bật chia sẻ bằng liên kết.',
    'Chọn ngay trên điện thoại: Mở link, chạm tim và xem lại những ảnh yêu thích.',
    'Rõ bộ ảnh cần xử lý: Studio kiểm tra và chốt danh sách lựa chọn.',
    'Lọc RAW/JPEG trên máy: Đối chiếu tên file từ danh sách đã chốt.',
  ])
  const questions = ['Khách có cần tạo tài khoản không?', 'Ảnh được lưu ở đâu?', 'Khách đổi ý thì sao?', 'Lọc file có tải ảnh lên máy chủ không?']
  expect(node('FAQPage').mainEntity.map((item: { name: string }) => item.name)).toEqual(questions)
  await expect(page.locator('#faq summary')).toHaveCount(4)
  await expect(page.locator('#faq summary')).toContainText(questions)
})

for (const publicRoute of PUBLIC_PAGES) {
  test(`SSR SEO metadata for ${publicRoute.path}`, async ({ request, page, baseURL }) => {
    const origin = new URL(baseURL!).origin
    const url = `${origin}${publicRoute.path}`
    const [title, description] = SEARCH_DATA[publicRoute.path as keyof typeof SEARCH_DATA]
    const html = await (await request.get(publicRoute.path)).text()
    const image = `${origin}/images/og/zeno-studio.png`
    await page.goto(publicRoute.path)
    await expect(page).toHaveTitle(title)
    expect(html.match(/<link\b[^>]*rel="canonical"[^>]*>/g)).toHaveLength(1)
    expect(attr(tag(html, 'rel', 'canonical'), 'href')).toBe(url)
    expect(attr(tag(html, 'property', 'og:url'), 'content')).toBe(url)
    expect(attr(tag(html, 'name', 'description'), 'content')).toBe(description)
    expect(attr(tag(html, 'property', 'og:title'), 'content')).toBe(title)
    expect(attr(tag(html, 'property', 'og:description'), 'content')).toBe(description)
    expect(attr(tag(html, 'property', 'og:image'), 'content')).toBe(image)
    expect(attr(tag(html, 'name', 'twitter:image'), 'content')).toBe(image)
    expect(attr(tag(html, 'property', 'og:image:type'), 'content')).toBe('image/png')
    expect(attr(tag(html, 'property', 'og:image:width'), 'content')).toBe('1200')
    expect(attr(tag(html, 'property', 'og:image:height'), 'content')).toBe('630')
    expect(attr(tag(html, 'property', 'og:image:alt'), 'content')).toContain('Zeno Studio')
    expect(attr(tag(html, 'name', 'twitter:image:alt'), 'content')).toContain('Zeno Studio')
  })
}

test('canonical and social URL omit public query strings', async ({ request, baseURL }) => {
  const html = await (await request.get('/create?token=secret')).text()
  const canonical = `${new URL(baseURL!).origin}/create`
  expect(attr(tag(html, 'rel', 'canonical'), 'href')).toBe(canonical)
  expect(attr(tag(html, 'property', 'og:url'), 'content')).toBe(canonical)
})

test('album, guest and studio private routes are not indexable', async ({ request }) => {
  const privatePaths = [
    '/album/00000000-0000-0000-0000-000000000000?token=secret',
    '/guest/albums/00000000-0000-0000-0000-000000000000',
    '/studio/albums/00000000-0000-0000-0000-000000000000',
    '/studio/members',
  ]
  for (const path of privatePaths) {
    const response = await request.get(path, { maxRedirects: 0 })
    expect(response.headers()['x-robots-tag'], path).toBe('noindex, nofollow')
  }
})
