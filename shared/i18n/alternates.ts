import { isLocalizedPath, localePath, type Locale } from './locale'

/** The `hreflang` set of a public page; empty for other pages and when only one language is enabled. */
export function localeAlternates(path: string, enabled: readonly Locale[]): Array<{ hreflang: string; path: string }> {
  if (enabled.length < 2 || !isLocalizedPath(path)) return []
  return [
    ...enabled.map(locale => ({ hreflang: locale, path: localePath(path, locale, enabled) })),
    { hreflang: 'x-default', path: localePath(path, enabled[0]!, enabled) },
  ]
}
