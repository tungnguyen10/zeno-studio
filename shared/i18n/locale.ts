import { CONTENT_PAGES } from '../content-pages'

// Imported by nuxt.config.ts, server routes and the client, so no Vue or Nuxt imports here.
export const LOCALES = ['en', 'vi', 'ja'] as const
export type Locale = typeof LOCALES[number]
export type LocaleContext = 'studio' | 'client'

export const LOCALE_LABELS: Record<Locale, string> = { en: 'English', vi: 'Tiếng Việt', ja: '日本語' }
export const LOCALE_TAGS: Record<Locale, string> = { en: 'en-US', vi: 'vi-VN', ja: 'ja-JP' }
export const LOCALE_COOKIES: Record<LocaleContext, string> = { studio: 'zeno_lang_studio', client: 'zeno_lang_client' }
export const LOCALIZED_PATHS: readonly string[] = ['/', '/create', '/tools/file-filter', ...CONTENT_PAGES.map(page => page.path)]
/** Asked in the offered language, so it cannot come from the dictionary of the current one. */
export const LOCALE_SUGGESTIONS: Record<Locale, { text: string; accept: string; dismiss: string }> = {
  en: { text: 'View this page in English?', accept: 'View in English', dismiss: 'Dismiss' },
  vi: { text: 'Xem trang này bằng tiếng Việt?', accept: 'Xem tiếng Việt', dismiss: 'Đóng' },
  ja: { text: '日本語で表示しますか？', accept: '日本語で表示', dismiss: '閉じる' },
}

function isLocale(value: unknown): value is Locale {
  return (LOCALES as readonly unknown[]).includes(value)
}

/** The first entry is the default locale. */
export function enabledLocales(value: unknown): Locale[] {
  const listed = typeof value === 'string' ? value.split(',').map(entry => entry.trim()).filter(isLocale) : []
  return listed.length ? [...new Set(listed)] : ['vi']
}

export function parseAcceptLanguage(header: string | undefined): string[] {
  return (header ?? '')
    .split(',')
    .map((entry) => {
      const [tag = '', ...params] = entry.split(';').map(part => part.trim())
      const weight = params.find(param => param.startsWith('q='))
      return { tag, q: weight ? Number(weight.slice(2)) : 1 }
    })
    .filter(({ tag, q }) => tag && tag !== '*' && q > 0 && q <= 1)
    .sort((a, b) => b.q - a.q)
    .map(({ tag }) => tag)
}

export function matchLocale(preferred: readonly string[], enabled: readonly Locale[]): Locale | null {
  for (const tag of preferred) {
    const primary = tag.split('-')[0]!.toLowerCase()
    const match = enabled.find(locale => locale === primary)
    if (match) return match
  }
  return null
}

/** Only public localized paths are split; any other path comes back unchanged. */
export function splitLocalePath(path: string): { prefix: Locale | null; path: string } {
  if (!path.startsWith('/')) return { prefix: null, path }
  const [, first, ...rest] = path.replace(/(.)\/$/, '$1').split('/')
  const prefix = isLocale(first) ? first : null
  const bare = `/${(prefix ? rest : [first, ...rest]).join('/')}`
  return LOCALIZED_PATHS.includes(bare) ? { prefix, path: bare } : { prefix: null, path }
}

export function isLocalizedPath(path: string): boolean {
  return LOCALIZED_PATHS.includes(splitLocalePath(path).path)
}

export function localePath(path: string, locale: Locale, enabled: readonly Locale[]): string {
  const suffixStart = path.search(/[?#]/)
  const pathname = suffixStart < 0 ? path : path.slice(0, suffixStart)
  if (!isLocalizedPath(pathname)) return path

  const bare = splitLocalePath(pathname).path
  const localized = locale === enabled[0] ? bare : `/${locale}${bare === '/' ? '' : bare}`
  return localized + path.slice(pathname.length)
}

export function localeRouteStatus(path: string, enabled: readonly Locale[]): 'ok' | 'redirect' | 'not-found' {
  const { prefix } = splitLocalePath(path)
  if (!prefix) return 'ok'
  if (prefix === enabled[0]) return 'redirect'
  return enabled.includes(prefix) ? 'ok' : 'not-found'
}

export function localeContext(path: string): LocaleContext {
  return path.startsWith('/album/') ? 'client' : 'studio'
}

/** A public localized URL decides alone; other pages use the saved cookie, then the browser. */
export function resolveLocale({ path, cookie, preferred, enabled }: {
  path: string
  cookie: unknown
  preferred: readonly string[]
  enabled: readonly Locale[]
}): Locale {
  const fallback = enabled[0]!
  if (isLocalizedPath(path)) {
    const { prefix } = splitLocalePath(path)
    return prefix && enabled.includes(prefix) ? prefix : fallback
  }
  return enabled.find(locale => locale === cookie) ?? matchLocale(preferred, enabled) ?? fallback
}
