import { describe, expect, it } from 'vitest'
import { localeAlternates } from '../../shared/i18n/alternates'

const all = ['en', 'vi', 'ja'] as const

describe('locale alternates', () => {
  it('lists every enabled language and the default, from any form of the page path', () => {
    expect(localeAlternates('/vi/create', all)).toEqual([
      { hreflang: 'en', path: '/create' },
      { hreflang: 'vi', path: '/vi/create' },
      { hreflang: 'ja', path: '/ja/create' },
      { hreflang: 'x-default', path: '/create' },
    ])
  })

  it('has none with a single language', () => {
    expect(localeAlternates('/create', ['vi'])).toEqual([])
  })

  it('has none for pages without localized URLs', () => {
    expect(localeAlternates('/studio', all)).toEqual([])
    expect(localeAlternates('/album/abc', all)).toEqual([])
  })
})
