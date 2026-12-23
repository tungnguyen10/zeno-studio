import { expect, test } from '@playwright/test'

// The default configuration enables Vietnamese only.
test('the vi prefix redirects to the unprefixed page', async ({ request }) => {
  const response = await request.get('/vi', { maxRedirects: 0 })
  expect(response.status()).toBe(302)
  expect(response.headers().location).toBe('/')
})

test('prefixes of disabled languages do not exist', async ({ request }) => {
  for (const path of ['/ja', '/en', '/ja/create', '/JA', '/En/create']) {
    expect((await request.get(path)).status(), path).toBe(404)
  }
})

test('browser and cookie preferences do not change the language', async ({ request }) => {
  const response = await request.get('/studio', { headers: { 'accept-language': 'ja', cookie: 'zeno_lang_studio=ja' } })
  expect(await response.text()).toMatch(/<html[^>]*\slang="vi"/)
  expect(response.headers().vary ?? '').not.toContain('Accept-Language')
  expect(response.headers()['cache-control'] ?? '').not.toContain('private')
})
