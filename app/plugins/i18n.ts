import { createI18n } from 'vue-i18n'
import { loadMessages } from '~~/i18n/messages'
import { readLocaleCookie } from '~/lib/locale-cookie'
import { enabledLocales, isLocalizedPath, parseAcceptLanguage, resolveLocale, type Locale } from '~~/shared/i18n/locale'

/** Each claim returns a check that turns false once a newer claim is made. */
function latestOnly() {
  let latest = 0
  return () => {
    const mine = ++latest
    return () => mine === latest
  }
}

// Everything here is created per app instance, so concurrent server requests never share a language.
export default defineNuxtPlugin({
  name: 'i18n',
  async setup(nuxtApp) {
    const enabled = enabledLocales(useRuntimeConfig().public.locales)
    const path = useRouter().currentRoute.value.path

    // The server decides once; the client reuses that answer so both render the same language.
    const locale = useState<Locale>('locale', () => resolveLocale({
      path,
      cookie: readLocaleCookie(path),
      preferred: import.meta.server
        ? parseAcceptLanguage(useRequestHeaders(['accept-language'])['accept-language'])
        : navigator.languages,
      enabled,
    }))

    useHead({ htmlAttrs: { lang: locale } })

    // These pages differ by cookie and browser language at the same URL.
    if (import.meta.server && enabled.length > 1 && !isLocalizedPath(path)) {
      useResponseHeader('vary').value = 'Cookie, Accept-Language'
      useResponseHeader('cache-control').value = 'private, no-cache'
    }

    const i18n = createI18n({ legacy: false, locale: locale.value as string, messages: {} })
    async function load(next: Locale): Promise<void> {
      if (i18n.global.availableLocales.includes(next)) return
      i18n.global.setLocaleMessage(next, await loadMessages(next))
    }
    function activate(next: Locale): void {
      i18n.global.locale.value = next
      locale.value = next
    }
    await load(locale.value)
    nuxtApp.vueApp.use(i18n)

    return {
      provide: {
        appLocale: { enabled, load, activate, claimNavigation: latestOnly(), claimChange: latestOnly() },
      },
    }
  },
})
