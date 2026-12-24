import { createI18n } from 'vue-i18n'
import { describe, expect, it } from 'vitest'
import en from '../../i18n/locales/en/filter.json'
import ja from '../../i18n/locales/ja/filter.json'
import vi from '../../i18n/locales/vi/filter.json'
import { localFilterError, translateFilterText, type FilterText } from '../../app/lib/local-filter-error'
import { destinationConflicts, LocalFilterError, parseDestinationPath } from '../../shared/domain/destination-path'
import { buildFilterReports } from '../../shared/domain/local-filter-reports'

const i18n = createI18n({ legacy: false, locale: 'vi', messages: { vi: { filter: vi }, en: { filter: en }, ja: { filter: ja } } as Record<string, Record<string, any>> })
const say = (text: FilterText) => translateFilterText(i18n.global.t, text)

describe('browser failures as dictionary keys', () => {
  it.each([
    ['NotAllowedError', 'filter.code.browser.notAllowed'],
    ['NotFoundError', 'filter.code.browser.notFound'],
    ['NoModificationAllowedError', 'filter.code.browser.locked'],
    ['QuotaExceededError', 'filter.code.browser.diskFull'],
    ['NotReadableError', 'filter.code.browser.notReadable'],
  ])('maps %s', (name, key) => {
    const text = localFilterError(new DOMException('raw browser words', name), 'filter.error.copy')
    expect(text).toEqual({ key })
    for (const locale of ['vi', 'en', 'ja']) {
      i18n.global.locale.value = locale
      expect(say(text)).not.toBe(key)
      expect(say(text)).not.toContain('raw browser words')
    }
    i18n.global.locale.value = 'vi'
  })

  it('maps the codes the project throws', () => {
    expect(localFilterError(new LocalFilterError('copy.sameFile'), 'filter.error.copy')).toEqual({ key: 'filter.code.copy.sameFile' })
    let thrown: unknown
    try { parseDestinationPath('../up') } catch (error) { thrown = error }
    expect(say(localFilterError(thrown, 'filter.error.path'))).toBe('Tên thư mục không hợp lệ trên macOS hoặc Windows.')
    try { parseDestinationPath('/abs') } catch (error) { thrown = error }
    expect(say(localFilterError(thrown, 'filter.error.path'))).toBe('Chỉ nhập đường dẫn con trong thư mục RAW.')
  })

  it('uses the fallback for anything else and never the browser text', () => {
    for (const cause of [new Error('secret words'), new DOMException('secret words', 'DataError'), 'secret words', null]) {
      expect(localFilterError(cause, 'filter.error.copy')).toEqual({ key: 'filter.error.copy' })
    }
  })

  it('translates a sentence that carries another', () => {
    expect(say({ key: 'filter.message.matchFailed', reason: { key: 'filter.reason.unknown' } })).toBe('Không so khớp được: lỗi không xác định')
  })
})

describe('destination conflicts', () => {
  const item = (sourcePath: string, outputPath: string) => ({ sourcePath, outputPath })

  it('tells them apart by kind, whatever the file is called', () => {
    const found = destinationConflicts([
      item('a/x đã có ở đích', 'x đã có ở đích'),
      item('b/x đã có ở đích', 'x đã có ở đích'),
      item('c/B.CR3', 'B.CR3'),
      item('d/C.CR3', 'bad: đã có ở đích'),
    ], new Set(['b.cr3']))
    expect(found).toEqual([
      { path: 'x đã có ở đích', kind: 'duplicate' },
      { path: 'B.CR3', kind: 'exists' },
      { path: 'bad: đã có ở đích', kind: 'invalidName' },
    ])
  })
})

describe('reports', () => {
  it('keeps the Vietnamese report byte for byte', () => {
    const reason = (code: string) => say({ key: `filter.code.${code}` })
    const rows = [
      ['a', 'copy.stopped', 'cancelled'], ['b', 'copy.exists', 'skipped'], ['c', 'source.noRead', 'failed'],
      ['d', 'destination.noWrite', 'failed'], ['e', 'copy.sameFile', 'partial'], ['f', 'copy.sizeMismatch', 'partial'],
      ['g', 'copy.failed', 'failed'], ['h', 'report.ambiguousSkipped', 'ambiguous'], ['i', 'report.unknownSkipped', 'skipped'],
    ] as const
    const reports = buildFilterReports('2',
      rows.map(([id]) => ({ photoId: id, originalFilename: `${id}.JPG`, notes: [] })),
      rows.map(([id, code, status]) => ({ photoId: id, sourcePath: `${id}.CR3`, outputPath: '', status, reason: reason(code) })))
    expect(reports.report).toBe('\uFEFF' + [
      'original_filename,matched_source,output_path,status,reason',
      'a.JPG,a.CR3,,cancelled,Đã dừng trước khi copy',
      'b.JPG,b.CR3,,skipped,File đích đã tồn tại',
      'c.JPG,c.CR3,,failed,Không có quyền đọc file nguồn',
      'd.JPG,d.CR3,,failed,Không có quyền ghi thư mục đích',
      'e.JPG,e.CR3,,partial,Nguồn và đích là cùng một file',
      'f.JPG,f.CR3,,partial,Kích thước file đích không khớp',
      'g.JPG,g.CR3,,failed,Không thể copy file',
      'h.JPG,h.CR3,,ambiguous,Đã bỏ qua file mơ hồ',
      'i.JPG,i.CR3,,skipped,bỏ qua vì đã có RAW',
      '',
    ].join('\r\n'))
  })
})
