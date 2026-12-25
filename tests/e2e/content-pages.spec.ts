import { expect, test } from '@playwright/test'
import { pageContent } from '../support/page-content'

// The default configuration enables Vietnamese only.
test('content pages are Vietnamese at the unprefixed address', async ({ request }) => {
  const html = await (await request.get('/features/photo-selection')).text()
  expect(html).toMatch(/<html[^>]*\slang="vi"/)
  expect(html).toContain(pageContent('/features/photo-selection', 'vi').body.heading)
  expect(html).not.toContain('hreflang')

  const prefixed = await request.get('/vi/features/photo-selection', { maxRedirects: 0 })
  expect(prefixed.status()).toBe(302)
  expect(prefixed.headers().location).toBe('/features/photo-selection')
  expect((await request.get('/ja/features/photo-selection')).status()).toBe(404)
})
