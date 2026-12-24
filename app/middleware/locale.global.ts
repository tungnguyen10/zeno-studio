import { localeRouteStatus, splitLocalePath } from '~~/shared/i18n/locale'

export default defineNuxtRouteMiddleware(async (to) => {
  const nuxtApp = useNuxtApp()
  // While an error page is being rendered or hydrated, keep it instead of judging the URL again.
  if ((import.meta.server || nuxtApp.isHydrating) && useError().value) return

  const { enabled, load, resolve, claimNavigation } = nuxtApp.$appLocale
  // Routes match case-insensitively, so `/JA` reaches the `/ja` alias without being a language prefix.
  const miscased = !splitLocalePath(to.path).prefix && !!splitLocalePath(to.path.toLowerCase()).prefix
  const status = miscased ? 'not-found' : localeRouteStatus(to.path, enabled)
  if (status === 'not-found') return createError({ status: 404, statusText: 'Page Not Found', fatal: true })
  if (status === 'redirect') {
    return navigateTo({ path: splitLocalePath(to.path).path, query: to.query, hash: to.hash }, { redirectCode: 302, replace: true })
  }

  // The plugin already chose the language of the first page, on the server and while hydrating.
  if (import.meta.server || nuxtApp.isHydrating) return

  const { isLatest, activateOnArrival } = claimNavigation(to)
  try {
    await load(resolve(to.path))
  } catch {
    // Usually a tab left open across a deploy. The router would swallow a thrown error and leave the link dead.
    if (!isLatest()) return
    const marker = reloadMarker()
    reloadNuxtApp({ path: to.fullPath })
    // An unchanged marker means the reload was skipped as a likely loop: move on in the current language instead.
    if (marker && marker === reloadMarker()) return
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
