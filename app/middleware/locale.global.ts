import { FILE_FILTER_CONTENT, contentPage } from '~~/shared/content-pages'
import { localeRouteStatus, splitLocalePath, type Locale } from '~~/shared/i18n/locale'

export default defineNuxtRouteMiddleware(async (to) => {
  const nuxtApp = useNuxtApp()
  // While an error page is being rendered or hydrated, keep it instead of judging the URL again.
  if ((import.meta.server || nuxtApp.isHydrating) && useError().value) return

  const { enabled, load, resolve, claimNavigation } = nuxtApp.$appLocale
  // Routes match case-insensitively, so `/JA` reaches the `/ja` alias without being a language prefix.
  const lower = splitLocalePath(to.path.toLowerCase())
  const { prefix, path } = splitLocalePath(to.path)
  const miscased = !prefix && (!!lower.prefix || (!contentPage(path) && !!contentPage(lower.path)))
  const status = miscased ? 'not-found' : localeRouteStatus(to.path, enabled)
  if (status === 'not-found') return createError({ status: 404, statusText: 'Page Not Found', fatal: true })
  if (status === 'redirect') {
    return navigateTo({ path: splitLocalePath(to.path).path, query: to.query, hash: to.hash }, { redirectCode: 302, replace: true })
  }

  const contents = usePageContentState()
  async function loadPageContent(locale: Locale) {
    // Loaded on demand, so the pages without such text, the client album above all, do not download the loader.
    if (!contentPage(path) && path !== FILE_FILTER_CONTENT.path) return
    const key = pageContentKey(locale, to.path)
    if (contents.value[key]) return
    const { loadContent } = await import('~~/i18n/content')
    const content = await loadContent(locale, path)
    if (content) contents.value = { ...contents.value, [key]: content }
  }

  // The plugin already chose the language of the first page, on the server and while hydrating.
  if (import.meta.server) return loadPageContent(useAppLocale().locale.value)
  if (nuxtApp.isHydrating) return

  const { isLatest, activateOnArrival } = claimNavigation(to)
  try {
    // Both before the switch, so a page's words, title and language change together.
    const next = resolve(to.path)
    await Promise.all([load(next), loadPageContent(next)])
  } catch {
    // Usually a tab left open across a deploy. The router would swallow a thrown error and leave the link dead.
    if (!isLatest()) return
    const marker = reloadMarker()
    reloadNuxtApp({ path: to.fullPath })
    // An unchanged marker means the reload was skipped as a likely loop: move on in the current language instead.
    if (marker && marker === reloadMarker()) {
      if (!contentPage(path) || contents.value[pageContentKey(useAppLocale().locale.value, to.path)]) return
      // A content page has nothing to show without its text. The server sends the text with the page, so this cannot loop.
      window.location.assign(to.fullPath)
    }
    // Left unsettled, never aborted: after Back or Forward an abort makes the router step through history
    // again to undo it, which cancels the reload that is under way.
    return new Promise<never>(() => {})
  }
  activateOnArrival()
})

/** What `reloadNuxtApp` records about its last reload. */
function reloadMarker(): string | null {
  try {
    return sessionStorage.getItem('nuxt:reload')
  } catch {
    return null
  }
}
