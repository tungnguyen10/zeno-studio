import { CONTENT_PAGES, contentPage } from '../shared/content-pages'
import type { Locale } from '../shared/i18n/locale'
import type { ContentBody, ContentLink, ContentMeta, PageContent } from './content/types'

const load = async <T>(locale: Locale, name: string): Promise<T> => (await import(`./content/${locale}/${name}.json`)).default

/**
 * The text of one page, kept out of the dictionary that every page downloads. `path` has no language prefix.
 * Null when it is not a content page.
 */
export async function loadContent(locale: Locale, path: string): Promise<PageContent | null> {
  const page = contentPage(path)
  if (!page) return null
  const [meta, body] = await Promise.all([load<Record<string, ContentMeta>>(locale, 'meta'), load<ContentBody>(locale, page.key)])
  const related = page.related.map((key): ContentLink => {
    const { link, description } = meta[key]!
    return { path: CONTENT_PAGES.find(item => item.key === key)!.path, link, description }
  })
  return { meta: meta[page.key]!, body, related }
}
