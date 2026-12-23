import { LOCALE_COOKIES, localeContext } from '~~/shared/i18n/locale'

/** The raw saved choice for this path. The default decoder throws on a malformed value, so none is applied. */
export function readLocaleCookie(path: string): unknown {
  return useCookie(LOCALE_COOKIES[localeContext(path)], { readonly: true, decode: value => value }).value
}
