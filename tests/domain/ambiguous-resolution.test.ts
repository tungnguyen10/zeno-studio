import { describe, expect, it } from 'vitest'
import { ambiguousFolderOptions, applyFolderPreference, keepValidResolutions, resolveAmbiguousByFolder, skipRemaining } from '../../shared/domain/ambiguous-resolution'
import type { Ambiguous } from '../../shared/domain/ambiguous-resolution'

const amb = (photoId: string, ...paths: string[]): Ambiguous => ({
  photoId,
  requested: `${photoId}.JPG`,
  extension: 'cr3',
  files: paths.map(path => ({ name: path.split('/').at(-1)!, path })),
})

const list = [
  amb('a', 'Ngay1/a.CR3', 'Backup/a.CR3'),
  amb('b', 'Ngay1/b.CR3', 'Backup/b.CR3'),
  amb('c', 'Ngay1/x/c.CR3', 'Ngay1/c.CR3'),
]

describe('ambiguous resolution by folder', () => {
  it('ranks folders by how many photos they resolve', () => {
    expect(ambiguousFolderOptions(list)).toEqual([
      { folder: 'Backup', resolves: 2 },
      { folder: 'Ngay1', resolves: 2 },
      { folder: 'Ngay1/x', resolves: 1 },
    ])
  })

  it('resolves every photo with exactly one candidate in the folder and keeps manual picks', () => {
    expect(resolveAmbiguousByFolder(list, 'Backup', { 'a:cr3': 'Ngay1/a.CR3' })).toEqual({
      'a:cr3': 'Ngay1/a.CR3',
      'b:cr3': 'Backup/b.CR3',
    })
  })

  it('skips the rest and drops stale picks', () => {
    expect(skipRemaining(list, { 'a:cr3': 'Backup/a.CR3' })).toEqual({
      'a:cr3': 'Backup/a.CR3',
      'b:cr3': '__skip__',
      'c:cr3': '__skip__',
    })
    expect(keepValidResolutions(list.slice(0, 1), { 'a:cr3': 'Gone/a.CR3', 'b:cr3': 'Backup/b.CR3' })).toEqual({})
  })

  it('does not treat a folder as a prefix of a sibling with a longer name', () => {
    const prefixed = [
      amb('d', 'Ngay10/d.CR3', 'Other/d.CR3'),
      amb('e', 'Ngay1/e.CR3', 'Other/e.CR3'),
    ]
    expect(resolveAmbiguousByFolder(prefixed, 'Ngay1', {})).toEqual({ 'e:cr3': 'Ngay1/e.CR3' })
    expect(ambiguousFolderOptions(prefixed)).toEqual([
      { folder: 'Other', resolves: 2 },
      { folder: 'Ngay1', resolves: 1 },
      { folder: 'Ngay10', resolves: 1 },
    ])
  })

  it('matches the root folder only for files without a slash', () => {
    const rooted = [
      amb('f', 'f.CR3', 'Sub/f.CR3'),
      amb('g', 'Sub/g.CR3', 'Other/g.CR3'),
    ]
    expect(resolveAmbiguousByFolder(rooted, '', {})).toEqual({ 'f:cr3': 'f.CR3' })
    expect(ambiguousFolderOptions(rooted)).toEqual([
      { folder: 'Sub', resolves: 2 },
      { folder: '', resolves: 1 },
      { folder: 'Other', resolves: 1 },
    ])
  })

  it('keeps an existing skip when skipping the rest', () => {
    expect(skipRemaining(list, { 'a:cr3': '__skip__' })).toEqual({
      'a:cr3': '__skip__',
      'b:cr3': '__skip__',
      'c:cr3': '__skip__',
    })
  })

  describe('applyFolderPreference', () => {
    it('reports which photos the folder assigned', () => {
      expect(applyFolderPreference(list, 'Backup', { 'a:cr3': 'Ngay1/a.CR3' }, new Set())).toEqual({
        resolutions: { 'a:cr3': 'Ngay1/a.CR3', 'b:cr3': 'Backup/b.CR3' },
        assigned: ['b:cr3'],
      })
    })

    it('switching folders replaces picks an earlier folder choice made', () => {
      const first = applyFolderPreference(list, 'Backup', {}, new Set())
      expect(first.assigned).toEqual(['a:cr3', 'b:cr3'])
      const second = applyFolderPreference(list, 'Ngay1/x', first.resolutions, new Set(first.assigned))
      // c resolves in Ngay1/x; a and b were only picked by Backup, so they are released.
      expect(second).toEqual({ resolutions: { 'c:cr3': 'Ngay1/x/c.CR3' }, assigned: ['c:cr3'] })
      const third = applyFolderPreference(list, 'Ngay1', first.resolutions, new Set(first.assigned))
      expect(third.resolutions).toEqual({ 'a:cr3': 'Ngay1/a.CR3', 'b:cr3': 'Ngay1/b.CR3' })
    })

    it('keeps manual picks and manual skips when the folder changes', () => {
      const current = { 'a:cr3': 'Backup/a.CR3', 'b:cr3': '__skip__', 'c:cr3': 'Ngay1/c.CR3' }
      const result = applyFolderPreference(list, 'Ngay1', current, new Set(['c:cr3']))
      expect(result.resolutions).toEqual({ 'a:cr3': 'Backup/a.CR3', 'b:cr3': '__skip__' })
      expect(result.assigned).toEqual([])
      const sub = applyFolderPreference(list, 'Ngay1/x', current, new Set(['c:cr3']))
      expect(sub).toEqual({ resolutions: { 'a:cr3': 'Backup/a.CR3', 'b:cr3': '__skip__', 'c:cr3': 'Ngay1/x/c.CR3' }, assigned: ['c:cr3'] })
    })
  })
})
