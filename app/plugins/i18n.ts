import { createI18n } from 'vue-i18n'
import { loadMessages } from '~~/i18n/messages'
import type { RouteLocationNormalized } from 'vue-router'
import { readLocaleCookie } from '~/lib/locale-cookie'
import { enabledLocales, isLocalizedPath, parseAcceptLanguage, resolveLocale, type Locale } from '~~/shared/i18n/locale'

declare module '#app' {
  interface NuxtPayload {
    /** The dictionary of the server-rendered language. */
    messages?: Awaited<ReturnType<typeof loadMessages>>
  }
}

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
    const router = useRouter()
    const path = router.currentRoute.value.path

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
    // The first dictionary travels with the page, so hydration neither waits for nor depends on its chunk.
    if (import.meta.server) nuxtApp.payload.messages = await loadMessages(locale.value)
    i18n.global.setLocaleMessage(locale.value, nuxtApp.payload.messages ?? await loadMessages(locale.value))
    nuxtApp.vueApp.use(i18n)

    function resolve(path: string): Locale {
      return resolveLocale({ path, cookie: readLocaleCookie(path), preferred: navigator.languages, enabled })
    }

    // The navigation that is under way, and those whose language is ready to apply once confirmed.
    let pending: RouteLocationNormalized | null = null
    const ready = new WeakSet<RouteLocationNormalized>()
    function claimNavigation(to: RouteLocationNormalized) {
      pending = to
      return {
        isLatest: () => pending === to,
        activateOnArrival: () => { ready.add(to) },
      }
    }
    if (import.meta.client) {
      // A cancelled or superseded navigation must leave the page on screen in its own language.
      router.afterEach((to, _from, failure) => {
        if (pending === to) pending = null
        // Resolved again here because the visitor may have chosen a language while the page was loading.
        if (!failure && ready.has(to)) activate(nuxtApp.runWithContext(() => resolve(to.path)) as Locale)
      })
      router.onError((_error, to) => { if (pending === to) pending = null })
    }

    return {
      provide: {
        appLocale: {
          enabled, load, activate, resolve, claimNavigation,
          pendingNavigation: () => pending,
          claimChange: latestOnly(),
        },
      },
    }
  },
})
