import { describe, expect, it } from 'vitest'
import { excludeUnderPaths, matchLocalFiles, matchLocalPhotos, unknownExtensionSummary } from '../../shared/domain/file-matching'

const local = (name: string, path = name) => ({ name, path })

describe('local file matching', () => {
  it('matches any RAW extension and flags unknown ones', () => {
    for (const name of ['A.raw', 'A.RWL', 'A.3fr']) expect(matchLocalPhotos([{ photoId: 'a', filename: 'A.JPG' }], [local(name)], { matchBy: 'stem', fileType: 'raw' }).matched).toHaveLength(1)
    const odd = matchLocalPhotos([{ photoId: 'a', filename: 'A.JPG' }], [local('A.zzz')], { matchBy: 'stem', fileType: 'raw' })
    expect(odd.matched[0]).toMatchObject({ unknownExtension: true })
  })
  it('never treats non-RAW files with the same stem as RAW', () => {
    const files = ['A.MOV', 'A.xmp', 'A.tif', 'A.txt', 'A.exe', 'A.wav', 'A.hif', 'A.aae', 'A.zip', 'A'].map(n => local(n)).concat(local('._A.CR3'))
    expect(matchLocalFiles(['A.JPG'], files, { matchBy: 'stem', fileType: 'raw' }).missing).toEqual(['A.JPG'])
  })
  it('skips unknown extensions when the photo already has a known RAW', () => {
    const result = matchLocalPhotos([{ photoId: 'a', filename: 'A.JPG' }], [local('A.CR3'), local('A.DNG'), local('A.xyz')], { matchBy: 'stem', fileType: 'raw' })
    expect(result.matched.map(item => item.file.name)).toEqual(['A.CR3', 'A.DNG'])
    expect(result.skippedUnknown.map(item => item.file.name)).toEqual(['A.xyz'])
    expect(unknownExtensionSummary(result)).toEqual([{ extension: 'xyz', copied: 0, skipped: 1 }])
  })
  it('lets Custom match any typed extension except executables', () => {
    expect(matchLocalFiles(['A.JPG'], [local('A.raw')], { matchBy: 'stem', fileType: 'custom', customExtensions: ['.raw'] }).matched).toHaveLength(1)
  })
  it('drops files under excluded destination paths', () => {
    const files = [local('A.CR3', 'A.CR3'), local('A.CR3', 'KhachA/DaLoc/A.CR3'), local('B.CR3', 'KhachA/DaLocX/B.CR3')]
    expect(excludeUnderPaths(files, ['khacha/daloc']).map(file => file.path)).toEqual(['A.CR3', 'KhachA/DaLocX/B.CR3'])
  })
  it('indexes a RAW and JPEG pair as two matches for one requested photo', () => {
    const result = matchLocalFiles(['Ảnh.001.JPG'], [local('Ảnh.001.CR3'), local('Ảnh.001.JPG')], { matchBy: 'stem', fileType: 'all' })
    expect(result.matched.map(item => item.file.name)).toEqual(['Ảnh.001.CR3', 'Ảnh.001.JPG'])
    expect(result.ambiguous).toEqual([])
  })

  it('supports PEF and keeps duplicate RAW extensions ambiguous', () => {
    expect(matchLocalFiles(['A.JPG'], [local('A.PEF')], { matchBy: 'stem', fileType: 'raw' }).matched).toHaveLength(1)
    expect(matchLocalFiles(['A.JPG'], [local('A.CR3', 'one/A.CR3'), local('a.cr3', 'two/a.cr3')], { matchBy: 'stem', fileType: 'raw' }).ambiguous).toHaveLength(1)
  })
  it('keeps duplicate requested filenames attached to stable photo IDs', () => {
    const result = matchLocalPhotos([{ photoId: 'one', filename: 'A.JPG' }, { photoId: 'two', filename: 'A.JPG' }], [local('A.CR3')], { matchBy: 'stem', fileType: 'raw' })
    expect(result.matched.map(item => item.photoId)).toEqual(['one', 'two'])
  })
  it('does not allow executable files through Custom', () => {
    expect(matchLocalFiles(['A.JPG'], [local('A.EXE')], { matchBy: 'stem', fileType: 'custom', customExtensions: ['.exe'] }).matched).toEqual([])
  })
  it('matches a selected JPEG to one RAW file by stem', () => {
    const result = matchLocalFiles(['DSC_0001.JPG'], [local('DSC_0001.CR3')], { matchBy: 'stem', fileType: 'raw' })
    expect(result.matched).toEqual([{ requested: 'DSC_0001.JPG', file: local('DSC_0001.CR3') }])
    expect(result.missing).toEqual([])
  })

  it('marks duplicate stems across folders as ambiguous instead of choosing one', () => {
    const files = [local('DSC_0001.CR3', 'a/DSC_0001.CR3'), local('DSC_0001.CR3', 'b/DSC_0001.CR3')]
    const result = matchLocalFiles(['DSC_0001.JPG'], files, { matchBy: 'stem', fileType: 'raw' })
    expect(result.matched).toEqual([])
    expect(result.ambiguous).toEqual([{ requested: 'DSC_0001.JPG', files }])
  })

  it('reports missing files and ignores unrelated extensions', () => {
    const result = matchLocalFiles(['DSC_0002.JPG'], [local('DSC_0002.TXT')], { matchBy: 'stem', fileType: 'all' })
    expect(result.missing).toEqual(['DSC_0002.JPG'])
  })
})
