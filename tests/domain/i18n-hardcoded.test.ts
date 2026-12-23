import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import baseline from './i18n-hardcoded-baseline.json'

const root = fileURLToPath(new URL('../..', import.meta.url))
// Accented Latin letters used by Vietnamese; U+1EA0–U+1EF9 holds the tone-marked combinations.
const vietnamese = /[àáâãèéêìíòóôõùúýăđĩũơư\u1EA0-\u1EF9]/iu
const comment = /^(\/\/|\*|\/\*|<!--)/
// Holds the language names shown in the language picker.
const exempt = ['shared/i18n/locale.ts']

const hasVietnamese = (source: string) => source.normalize('NFC').split('\n')
  .some(line => !comment.test(line.trim()) && vietnamese.test(line))

const found = ['app', 'server', 'shared']
  .flatMap(dir => readdirSync(join(root, dir), { recursive: true, withFileTypes: true }))
  .filter(entry => entry.isFile() && /\.(ts|vue)$/.test(entry.name))
  .map(entry => relative(root, join(entry.parentPath, entry.name)).split(sep).join('/'))
  .filter(file => !exempt.includes(file) && hasVietnamese(readFileSync(join(root, file), 'utf8')))
  .sort()

describe('hardcoded Vietnamese text', () => {
  it('recognises Vietnamese letters but not other scripts or comments', () => {
    for (const text of ['Tạo album', 'ĐIỀU KHOẢN', 'Lọc', 'Bảo mật', 'Tạo'.normalize('NFD')]) expect(hasVietnamese(text), text).toBe(true)
    for (const text of ['Create album – 10 × 2…', '言語を変更できませんでした。もう一度お試しください。', 'アルバムを作成', '© · → “quoted”']) expect(hasVietnamese(text), text).toBe(false)
    for (const text of ['// Tạo', '  * Tạo', '/* Tạo */', '  <!-- Tạo -->']) expect(hasVietnamese(text), text).toBe(false)
  })

  it('appears only in files listed in the baseline', () => {
    expect(found.filter(file => !baseline.includes(file)), 'Move this text to i18n/locales').toEqual([])
    expect(baseline.filter(file => !found.includes(file)), 'Remove translated files from the baseline').toEqual([])
  })

  it('keeps the baseline sorted and free of duplicates', () => {
    expect(baseline).toEqual([...new Set(baseline)].sort())
  })
})
