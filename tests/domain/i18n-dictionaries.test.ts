import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createI18n } from 'vue-i18n'
import { beforeAll, describe, expect, it } from 'vitest'
import { loadEmailMessages, loadMessages } from '../../i18n/messages'
import { ERROR_CODES } from '../../shared/domain/error-codes'
import { LOCALES, type Locale } from '../../shared/i18n/locale'
import { ACTION_KEYS } from '../../app/lib/error-code'

const localesDir = fileURLToPath(new URL('../../i18n/locales', import.meta.url))
const groupsOnDisk = (locale: Locale) => readdirSync(`${localesDir}/${locale}`)
  .filter(file => file.endsWith('.json'))
  .map(file => file.slice(0, -'.json'.length))
  .sort()
const readGroup = (locale: Locale, group: string): unknown => JSON.parse(readFileSync(`${localesDir}/${locale}/${group}.json`, 'utf8'))

function flatten(value: unknown, path: string, into: Record<string, string> = {}) {
  if (typeof value === 'string') into[path] = value
  else {
    expect(Object.prototype.toString.call(value), `${path} must be a string or a group of strings`).toBe('[object Object]')
    for (const [key, child] of Object.entries(value as object)) flatten(child, path ? `${path}.${key}` : key, into)
  }
  return into
}

const placeholders = (message: string) => [...new Set(message.match(/\{\w+\}/g))].sort()

const messages = {} as Record<Locale, Record<string, unknown>>
const flat = {} as Record<Locale, Record<string, string>>

beforeAll(async () => {
  for (const locale of LOCALES) {
    messages[locale] = { ...await loadMessages(locale), email: await loadEmailMessages(locale) }
    flat[locale] = flatten(messages[locale], '')
  }
})

describe.each(LOCALES)('%s dictionary', (locale) => {
  it('registers every group found on disk with its own language', () => {
    expect(Object.keys(messages[locale]).sort()).toEqual(groupsOnDisk(locale))
    expect(groupsOnDisk(locale)).toEqual(groupsOnDisk('en'))
    for (const group of groupsOnDisk(locale)) expect(messages[locale][group], group).toEqual(readGroup(locale, group))
  })

  it('keeps the email group out of the page dictionary', async () => {
    expect(Object.keys(await loadMessages(locale))).not.toContain('email')
  })

  it('has the same keys and placeholders as English, with no blank text', () => {
    expect(Object.keys(flat[locale]).sort()).toEqual(Object.keys(flat.en).sort())
    for (const [key, message] of Object.entries(flat[locale])) {
      expect(placeholders(message), `${locale} ${key}`).toEqual(placeholders(flat.en[key]!))
      expect(message.trim(), `${locale} ${key}`).not.toBe('')
    }
  })

  it('has a sentence for exactly every error code and action', () => {
    const under = (prefix: string) => Object.keys(flat[locale]).filter(key => key.startsWith(prefix)).map(key => key.slice(prefix.length)).sort()
    expect(under('errors.code.')).toEqual([...ERROR_CODES].sort())
    expect(under('errors.action.')).toEqual([...ACTION_KEYS].sort())
  })

  // Studio members and quick-create owners receive the other codes too, and have no studio to turn to.
  it('tells the reader to contact the studio only for codes that only customers receive', () => {
    const contactStudio = {
      en: /(contact|ask) the studio/i,
      vi: /(liên hệ|xin|hỏi) studio/i,
      ja: /スタジオ[^。]*(お問い合わせ|依頼|連絡)/,
    }[locale]
    const telling = Object.entries(flat[locale])
      .filter(([key, message]) => key.startsWith('errors.code.') && contactStudio.test(message))
      .map(([key]) => key.slice('errors.code.'.length)).sort()
    expect(telling).toEqual(['download.notAllowed', 'download.originalUnavailable', 'link.invalid', 'note.closed'])
  })

  it('formats every message with vue-i18n', () => {
    const i18n = createI18n({ legacy: false, locale, messages: { [locale]: messages[locale] as Record<string, string> } })
    for (const [key, message] of Object.entries(flat[locale])) {
      const params = Object.fromEntries(placeholders(message).map(name => [name.slice(1, -1), 'x']))
      expect(() => i18n.global.t(key, params), `${locale} ${key}`).not.toThrow()
      expect(i18n.global.t(key, params), `${locale} ${key}`).not.toBe(key)
    }
  })
})
