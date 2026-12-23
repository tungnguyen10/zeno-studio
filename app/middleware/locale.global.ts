import { readLocaleCookie } from '~/lib/locale-cookie'
import { localeRouteStatus, resolveLocale, splitLocalePath } from '~~/shared/i18n/locale'

export default defineNuxtRouteMiddleware(async (to) => {
  const nuxtApp = useNuxtApp()
  // While an error page is being rendered or hydrated, keep it instead of judging the URL again.
  if ((import.meta.server || nuxtApp.isHydrating) && useError().value) return

  const { enabled, load, activate, claimNavigation } = nuxtApp.$appLocale
  // Routes match case-insensitively, so `/JA` reaches the `/ja` alias without being a language prefix.
  const miscased = !splitLocalePath(to.path).prefix && !!splitLocalePath(to.path.toLowerCase()).prefix
  const status = miscased ? 'not-found' : localeRouteStatus(to.path, enabled)
  if (status === 'not-found') return createError({ status: 404, statusText: 'Page Not Found', fatal: true })
  if (status === 'redirect') {
    return navigateTo({ path: splitLocalePath(to.path).path, query: to.query, hash: to.hash }, { redirectCode: 302, replace: true })
  }

  // The plugin already chose the language of the first page, on the server and while hydrating.
  if (import.meta.server || nuxtApp.isHydrating) return

  const isLatest = claimNavigation()
  const next = resolveLocale({
    path: to.path,
    cookie: readLocaleCookie(to.path),
    preferred: navigator.languages,
    enabled,
  })
  await load(next)
  if (isLatest()) activate(next)
})
