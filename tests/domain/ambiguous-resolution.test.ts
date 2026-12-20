import { describe, expect, it } from 'vitest'
import { ambiguousFolderOptions, keepValidResolutions, resolveAmbiguousByFolder, skipRemaining } from '../../shared/domain/ambiguous-resolution'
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
})
