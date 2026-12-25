import { CONTENT_PAGES, FILE_FILTER_CONTENT, contentPage } from '../shared/content-pages'
import type { Locale } from '../shared/i18n/locale'
import type { ContentBody, ContentLink, ContentMeta, PageContent } from './content/types'

const load = async <T>(locale: Locale, name: string): Promise<T> => (await import(`./content/${locale}/${name}.json`)).default

/** The file filter keeps its search data and its name in the shared dictionary, like the other public pages. */
async function fileFilterMeta(locale: Locale): Promise<ContentMeta> {
  const [home, common] = await Promise.all([import(`./locales/${locale}/home.json`), import(`./locales/${locale}/common.json`)])
  return { ...home.default.pages.fileFilter, link: common.default.footer.filter }
}

/**
 * The text of one page, kept out of the dictionary that every page downloads. `path` has no language prefix.
 * Null when the page has no such text.
 */
export async function loadContent(locale: Locale, path: string): Promise<PageContent | null> {
  const page = path === FILE_FILTER_CONTENT.path ? FILE_FILTER_CONTENT : contentPage(path)
  if (!page) return null
  const [listed, fileFilter, body] = await Promise.all([
    load<Record<string, ContentMeta>>(locale, 'meta'), fileFilterMeta(locale), load<ContentBody>(locale, page.key),
  ])
  const meta: Record<string, ContentMeta> = { ...listed, [FILE_FILTER_CONTENT.key]: fileFilter }
  const related = page.related.map((key): ContentLink => {
    const { link, description } = meta[key]!
    return { path: [...CONTENT_PAGES, FILE_FILTER_CONTENT].find(item => item.key === key)!.path, link, description }
  })
  return { meta: meta[page.key]!, body, related }
}
