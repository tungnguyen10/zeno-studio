import { computed } from 'vue'
import { splitLocalePath, type Locale } from '~~/shared/i18n/locale'
import type { PageContent } from '~~/i18n/content/types'

export const pageContentKey = (locale: Locale, path: string) => `${locale}:${splitLocalePath(path).path}`

/** Filled by the locale middleware before a page is shown, and sent with the server-rendered page. */
export const usePageContentState = () => useState<Record<string, PageContent>>('page-content', () => ({}))

/** The text of the content page on screen. */
export function usePageContent() {
  const route = useRoute()
  const { locale } = useAppLocale()
  const contents = usePageContentState()
  // While leaving for a page in another language, this page stays on screen a moment: keep its text.
  return computed<PageContent>(previous => contents.value[pageContentKey(locale.value, route.path)] ?? previous!)
}
