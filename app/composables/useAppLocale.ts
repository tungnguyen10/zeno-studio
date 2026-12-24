import { computed } from 'vue'
import { LOCALE_COOKIES, isLocalizedPath, localeContext, localePath, type Locale } from '~~/shared/i18n/locale'

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365

export function useAppLocale() {
  const nuxtApp = useNuxtApp()
  const router = useRouter()
  const { enabled, load, activate, pendingNavigation, claimChange } = nuxtApp.$appLocale
  const state = useState<Locale>('locale')

  async function setLocale(next: Locale): Promise<void> {
    const isLatest = claimChange()
    try {
      await load(next)
    } catch (error) {
      // A choice that has since been replaced has nothing left to report.
      if (!isLatest()) return
      throw error
    }
    if (!isLatest()) return

    const current = router.currentRoute.value
    // A choice made while a page is loading applies to that page, so it is not pulled back to this one.
    const target = pendingNavigation() ?? current
    const { path, query, hash } = target
    // Written directly so the choice is stored before any navigation reads it.
    document.cookie = `${LOCALE_COOKIES[localeContext(path)]}=${next}; Max-Age=${ONE_YEAR_SECONDS}; Path=/; SameSite=Lax${import.meta.dev ? '' : '; Secure'}`

    // The URL decides the language of a public page; the middleware activates it on arrival.
    if (isLocalizedPath(path)) {
      // `force`: the router treats a page's prefixed aliases as the location it is already on.
      // The router rather than `navigateTo`, which does nothing while another navigation is in middleware.
      await router[target === current ? 'replace' : 'push']({ path: localePath(path, next, enabled), query, hash, force: true })
    } else if (!isLocalizedPath(current.path)) {
      activate(next)
    }
  }

  return {
    locale: computed(() => state.value),
    enabled,
    setLocale,
    localePath: (path: string) => localePath(path, state.value, enabled),
  }
}
