import { computed } from 'vue'
import { LOCALE_COOKIES, isLocalizedPath, localeContext, localePath, type Locale } from '~~/shared/i18n/locale'

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365

export function useAppLocale() {
  const nuxtApp = useNuxtApp()
  const router = useRouter()
  const { enabled, load, activate, claimChange } = nuxtApp.$appLocale
  const state = useState<Locale>('locale')

  async function setLocale(next: Locale): Promise<void> {
    const isLatest = claimChange()
    await load(next)
    if (!isLatest()) return

    const { path, query, hash } = router.currentRoute.value
    // Written directly so the choice is stored before any navigation reads it.
    document.cookie = `${LOCALE_COOKIES[localeContext(path)]}=${next}; Max-Age=${ONE_YEAR_SECONDS}; Path=/; SameSite=Lax${import.meta.dev ? '' : '; Secure'}`

    if (!isLocalizedPath(path)) return activate(next)
    // The URL decides the language of a public page; the middleware activates it on arrival.
    // `force`: the router treats a page's prefixed aliases as the location it is already on.
    await nuxtApp.runWithContext(() => navigateTo({ path: localePath(path, next, enabled), query, hash, force: true }, { replace: true }))
  }

  return {
    locale: computed(() => state.value),
    enabled,
    setLocale,
    localePath: (path: string) => localePath(path, state.value, enabled),
  }
}
