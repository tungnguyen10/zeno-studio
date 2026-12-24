import { LOCALE_COOKIES, localeContext } from '~~/shared/i18n/locale'

/** The raw saved choice for this path. The default decoder throws on a malformed value, so none is applied. */
export function readLocaleCookie(path: string): unknown {
  const name = LOCALE_COOKIES[localeContext(path)]
  if (import.meta.server) return useCookie(name, { readonly: true, decode: value => value }).value
  // Not `useCookie` here: outside a component it never removes the change listener it adds on each call.
  return document.cookie.split('; ').find(entry => entry.startsWith(`${name}=`))?.slice(name.length + 1)
}
