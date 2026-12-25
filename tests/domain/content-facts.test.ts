import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { loadContent } from '../../i18n/content'
import { LOCALES, type Locale } from '../../shared/i18n/locale'

const dictionary = (locale: Locale, group: string) => JSON.parse(readFileSync(`i18n/locales/${locale}/${group}.json`, 'utf8'))
// The pages use ’ where the studio dictionary has '.
const text = async (locale: Locale, path: string) => JSON.stringify((await loadContent(locale, path))!.body).replaceAll('’', '\'')

describe.each(LOCALES)('what the %s pages say about the product', (locale) => {
  const { album } = dictionary(locale, 'studio')
  const { filters } = dictionary(locale, 'filter').preview

  it('says downloads start on, like the database, and names the setting', async () => {
    const defaults = readdirSync('db/migrations').sort().flatMap(file =>
      [...readFileSync(`db/migrations/${file}`, 'utf8').matchAll(/download_enabled\b[^;,]*?DEFAULT (true|false)/gi)].map(match => match[1]))
    expect(defaults.at(-1)).toBe('true')
    expect(await text(locale, '/features/google-drive-gallery')).toContain(album.downloadSettings)
    const row = { en: 'On in a new album', vi: 'Album mới bật sẵn', ja: '新しいアルバムではオン' }[locale]
    expect(await text(locale, '/guides/google-drive-vs-selection-album')).toContain(row)
  })

  it('warns that an expired album is deleted 30 days later', async () => {
    const warning = { en: /deletes the album[^"]*30 days/, vi: /30 ngày[^"]*xóa album/, ja: /30日後に[^"]*削除/ }[locale]
    for (const path of ['/features/google-drive-gallery', '/features/photo-selection', '/guides/finalize-photo-selection']) expect(await text(locale, path), path).toMatch(warning)
  })

  it('names buttons and filters as the screens do', async () => {
    const finalize = await text(locale, '/guides/finalize-photo-selection')
    for (const label of [album.menu, album.reopen, album.tabPicks, album.tabNoted, album.tabAll]) expect(finalize).toContain(label)
    const raw = await text(locale, '/guides/find-raw-files-by-name')
    for (const label of [filters.missing, filters.ambiguous]) expect(raw).toContain(label)
  })
})
