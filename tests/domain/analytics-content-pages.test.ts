import { expect, it } from 'vitest'
import { safePage } from '../../app/lib/analytics-model'
import { CONTENT_PAGES } from '../../shared/content-pages'

const origin = 'https://studio.example'

it('reports every content page under its unprefixed path with its own title', () => {
  const titles = CONTENT_PAGES.map(({ path }) => {
    for (const prefix of ['', '/vi', '/ja']) expect(safePage(`${prefix}${path}?x=1`, origin).path).toBe(path)
    return safePage(path, origin).title
  })
  expect(titles).not.toContain('Trang khác')
  expect(new Set(titles).size).toBe(titles.length)
})

it('reports an unknown guide as another page', () => {
  expect(safePage('/guides/unknown', origin).path).toBe('/other')
})
