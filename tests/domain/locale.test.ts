import { describe, expect, it } from 'vitest'
import {
  enabledLocales,
  localeContext,
  localePath,
  localeRouteStatus,
  matchLocale,
  parseAcceptLanguage,
  resolveLocale,
  splitLocalePath,
  type Locale,
} from '../../shared/i18n/locale'

const all = ['en', 'vi', 'ja'] as const

describe('locale rules', () => {
  it('reads the enabled list', () => {
    expect(enabledLocales(undefined)).toEqual(['vi'])
    expect(enabledLocales('')).toEqual(['vi'])
    expect(enabledLocales('xx')).toEqual(['vi'])
    expect(enabledLocales(' en, vi,ja,en,xx ')).toEqual(['en', 'vi', 'ja'])
  })

  it('orders and matches browser languages', () => {
    expect(parseAcceptLanguage('zh-TW,en;q=0.5,ja-JP;q=0.8,vi;q=0,*;q=0.1')).toEqual(['zh-TW', 'ja-JP', 'en'])
    expect(parseAcceptLanguage(undefined)).toEqual([])
    expect(matchLocale(['zh-TW', 'ja-JP', 'en'], all)).toBe('ja')
    expect(matchLocale(['JA'], all)).toBe('ja')
    expect(matchLocale(['ja'], ['en', 'vi'])).toBeNull()
    expect(matchLocale(['jam'], all)).toBeNull()
  })

  it('drops malformed Accept-Language entries without throwing', () => {
    expect(parseAcceptLanguage(';;, ,;q=1,en;q=abc,ja;q=2,vi;q=-1,fr')).toEqual(['fr'])
  })

  it('splits only the public localized paths', () => {
    expect(splitLocalePath('/vi')).toEqual({ prefix: 'vi', path: '/' })
    expect(splitLocalePath('/vi/')).toEqual({ prefix: 'vi', path: '/' })
    expect(splitLocalePath('/ja/tools/file-filter/')).toEqual({ prefix: 'ja', path: '/tools/file-filter' })
    expect(splitLocalePath('/create')).toEqual({ prefix: null, path: '/create' })
    for (const path of ['/video', '/ja/studio', '/ja/album/abc', '/album/abc', '/studio/', '/ja/studio/']) {
      expect(splitLocalePath(path)).toEqual({ prefix: null, path })
    }
  })

  it('builds links', () => {
    expect(localePath('/', 'en', all)).toBe('/')
    expect(localePath('/', 'ja', all)).toBe('/ja')
    expect(localePath('/create', 'vi', all)).toBe('/vi/create')
    expect(localePath('/vi/create?a=1#b', 'ja', all)).toBe('/ja/create?a=1#b')
    expect(localePath('/vi/create', 'en', all)).toBe('/create')
    expect(localePath('/studio?studio=1', 'ja', all)).toBe('/studio?studio=1')
    expect(localePath('/', 'vi', ['vi'])).toBe('/')
  })

  it('leaves relative links alone', () => {
    for (const path of ['', 'create']) expect(splitLocalePath(path)).toEqual({ prefix: null, path })
    expect(localePath('#b', 'ja', all)).toBe('#b')
    expect(localePath('?a=1', 'ja', all)).toBe('?a=1')
  })

  it('decides what a prefixed URL does', () => {
    expect(localeRouteStatus('/', ['vi'])).toBe('ok')
    expect(localeRouteStatus('/vi', ['vi'])).toBe('redirect')
    expect(localeRouteStatus('/ja/create', ['vi'])).toBe('not-found')
    expect(localeRouteStatus('/en', all)).toBe('redirect')
    expect(localeRouteStatus('/ja', all)).toBe('ok')
    expect(localeRouteStatus('/ja', ['en', 'vi'])).toBe('not-found')
  })

  it('resolves the locale', () => {
    const r = (path: string, cookie: unknown, preferred: string[], enabled: readonly Locale[] = all) => resolveLocale({ path, cookie, preferred, enabled })
    expect(r('/', 'ja', ['vi'])).toBe('en') // a public URL decides alone
    expect(r('/vi/create', 'ja', ['ja'])).toBe('vi')
    expect(r('/studio', 'ja', ['vi'])).toBe('ja')
    expect(r('/studio', 'xx', ['vi'])).toBe('vi')
    expect(r('/studio', 'ja', ['fr'], ['en', 'vi'])).toBe('en')
    expect(r('/album/abc', undefined, [])).toBe('en')
    expect(r('/studio', 'en', ['en'], ['vi'])).toBe('vi')
    expect(localeContext('/album/abc')).toBe('client')
    expect(localeContext('/guest/albums/abc')).toBe('studio')
  })
})
