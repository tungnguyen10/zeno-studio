import { expect, test } from '@playwright/test'
import { CONTENT_PAGES } from '../../shared/content-pages'

const albumPath = '/album/11111111-1111-4111-8111-111111111111'
const head = (html: string) => html.match(/<(?:meta|link)\b[^>]*>/g) ?? []
const attr = (element: string | undefined, name: string) => element?.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1]

test('a localized page names itself and its other languages', async ({ request, baseURL }) => {
  const origin = new URL(baseURL!).origin
  const tags = head(await (await request.get('/ja/create?token=secret')).text())

  const canonical = tags.filter(tag => attr(tag, 'rel') === 'canonical')
  expect(canonical).toHaveLength(1)
  expect(attr(canonical[0], 'href')).toBe(`${origin}/ja/create`)
  expect(attr(tags.find(tag => attr(tag, 'property') === 'og:url'), 'content')).toBe(`${origin}/ja/create`)
  expect(attr(tags.find(tag => attr(tag, 'property') === 'og:locale'), 'content')).toBe('ja_JP')
  expect(tags.filter(tag => attr(tag, 'hreflang')).map(tag => [attr(tag, 'rel'), attr(tag, 'hreflang'), attr(tag, 'href')])).toEqual([
    ['alternate', 'en', `${origin}/create`],
    ['alternate', 'vi', `${origin}/vi/create`],
    ['alternate', 'ja', `${origin}/ja/create`],
    ['alternate', 'x-default', `${origin}/create`],
  ])
  expect(tags.filter(tag => tag.includes('secret'))).toEqual([])
})

test('private and unprefixed pages have no alternates', async ({ request }) => {
  for (const path of [`${albumPath}?token=x`, '/studio']) {
    const response = await request.get(path)
    expect(response.status(), path).toBe(200)
    expect(head(await response.text()).filter(tag => attr(tag, 'hreflang')), path).toEqual([])
  }
})

test('the sitemap lists every public page in every language', async ({ request, baseURL }) => {
  const origin = new URL(baseURL!).origin
  const body = await (await request.get('/sitemap.xml')).text()
  const listed = [...body.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1])
  expect(listed).toEqual([
    '/', '/vi', '/ja',
    '/create', '/vi/create', '/ja/create',
    '/tools/file-filter', '/vi/tools/file-filter', '/ja/tools/file-filter',
    ...CONTENT_PAGES.flatMap(({ path }) => [path, `/vi${path}`, `/ja${path}`]),
  ].map(path => `${origin}${path}`))
})

test('llms.txt links every language of a public page and /studio once', async ({ request, baseURL }) => {
  const origin = new URL(baseURL!).origin
  const body = await (await request.get('/llms.txt')).text()
  const links = [...body.matchAll(/^- \[[^\]]+\]\(([^)]+)\): /gm)].map(match => match[1])
  for (const path of ['/', '/vi', '/ja', '/vi/create', '/ja/tools/file-filter', '/studio']) {
    expect(links.filter(link => link === `${origin}${path}`), path).toHaveLength(1)
  }
  for (const heading of ['### English', '### Tiếng Việt', '### 日本語']) expect(body).toContain(heading)
})

test('/studio stays indexable', async ({ request }) => {
  expect((await request.get('/studio')).headers()['x-robots-tag']).toBeUndefined()
})
