import { describe, expect, it } from 'vitest'
import en from '../../i18n/locales/en/home.json'
import ja from '../../i18n/locales/ja/home.json'
import vi from '../../i18n/locales/vi/home.json'
import { loadContent } from '../../i18n/content'
import { CONTENT_PAGES, contentPage } from '../../shared/content-pages'
import { LOCALES, isLocalizedPath } from '../../shared/i18n/locale'

const home = { en, vi, ja }

/** Paths of empty or whitespace-only strings. */
function blankStrings(value: unknown, path = ''): string[] {
  if (typeof value === 'string') return value.trim() ? [] : [path]
  if (value === null || typeof value !== 'object') return []
  return Object.entries(value).flatMap(([key, child]) => blankStrings(child, `${path}.${key}`))
}

describe('content pages', () => {
  it('has unique paths and keys, real dates and existing related pages', () => {
    const keys = CONTENT_PAGES.map(page => page.key)
    expect(new Set(keys).size).toBe(keys.length)
    expect(new Set(CONTENT_PAGES.map(page => page.path)).size).toBe(CONTENT_PAGES.length)
    for (const page of CONTENT_PAGES) {
      expect(isLocalizedPath(page.path), page.path).toBe(true)
      for (const date of [page.published, page.updated]) expect(new Date(date).toISOString().slice(0, 10)).toBe(date)
      expect(page.updated >= page.published, page.key).toBe(true)
      expect(page.related.filter(key => ![...keys, 'file-filter'].includes(key) || key === page.key), page.key).toEqual([])
    }
  })

  it('finds a page by its exact unprefixed path', () => {
    expect(contentPage('/features/photo-selection')?.key).toBe('photo-selection')
    expect(contentPage('/vi/features/photo-selection')).toBeUndefined()
    expect(contentPage('/features/Photo-Selection')).toBeUndefined()
  })

  it.each(LOCALES)('has complete %s content', async (locale) => {
    for (const page of CONTENT_PAGES) {
      const content = (await loadContent(locale, page.path))!
      const reference = (await loadContent('en', page.path))!
      expect(blankStrings(content), page.key).toEqual([])
      expect(content.meta.title, page.key).toMatch(/ — Zeno Studio$/)
      expect(content.meta.title.length, page.key).toBeLessThanOrEqual(locale === 'ja' ? 45 : 70)
      expect(content.meta.description.length, page.key).toBeLessThanOrEqual(locale === 'ja' ? 120 : 165)
      expect(content.body.sections.map(section => section.id), page.key).toEqual(reference.body.sections.map(section => section.id))
      expect(content.related.map(item => item.path), page.key).toEqual(reference.related.map(item => item.path))
      expect(content.related, page.key).toHaveLength(page.related.length)
      if (locale !== 'en') expect(content.body.answer, page.key).not.toBe(reference.body.answer)
    }
  })

  it.each(LOCALES)('explains the file filter in %s without repeating its search data', async (locale) => {
    const content = (await loadContent(locale, '/tools/file-filter'))!
    const reference = (await loadContent('en', '/tools/file-filter'))!
    expect(blankStrings(content)).toEqual([])
    expect(content.meta).toMatchObject(home[locale].pages.fileFilter)
    expect(content.body.sections.map(section => section.id)).toEqual(reference.body.sections.map(section => section.id))
    if (locale !== 'en') expect(content.body.answer).not.toBe(reference.body.answer)
  })

  it('has no content for other paths', async () => {
    expect(await loadContent('en', '/album/x')).toBeNull()
    expect(await loadContent('en', '/guides/unknown')).toBeNull()
  })
})
