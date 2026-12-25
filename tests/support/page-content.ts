import { readFileSync } from 'node:fs'
import type { ContentBody, ContentMeta } from '../../i18n/content/types'
import { FILE_FILTER_CONTENT, contentPage } from '../../shared/content-pages'
import type { Locale } from '../../shared/i18n/locale'

const read = (locale: Locale, name: string) => JSON.parse(readFileSync(new URL(`../../i18n/content/${locale}/${name}.json`, import.meta.url), 'utf8'))

/** Read from disk: Playwright's loader refuses the JSON imports that `loadContent` uses. */
export function pageContent(path: string, locale: Locale): { meta: ContentMeta; body: ContentBody } {
  if (path === FILE_FILTER_CONTENT.path) {
    const dictionary = (name: string) => JSON.parse(readFileSync(new URL(`../../i18n/locales/${locale}/${name}.json`, import.meta.url), 'utf8'))
    return { meta: { ...dictionary('home').pages.fileFilter, link: dictionary('common').footer.filter }, body: read(locale, FILE_FILTER_CONTENT.key) }
  }
  const { key } = contentPage(path)!
  return { meta: read(locale, 'meta')[key], body: read(locale, key) }
}
