import type { RouterConfig } from '@nuxt/schema'
import { splitLocalePath } from '~~/shared/i18n/locale'

export default {
  scrollBehavior(to, from, savedPosition) {
    if (to.hash.startsWith('#admin-')) return { top: 0 }
    // A language change keeps the reader where they are. The first load has no matched `from`.
    const next = splitLocalePath(to.path)
    const previous = splitLocalePath(from.path)
    if (from.matched.length && next.path === previous.path && next.prefix !== previous.prefix) return false
    if (savedPosition) return savedPosition
    if (to.hash) return { el: to.hash }
    return { top: 0 }
  },
} satisfies RouterConfig
