import { describe, expect, it } from 'vitest'
import { parseRequestedNames } from '../../shared/domain/requested-names'

describe('parseRequestedNames', () => {
  it('splits pasted names and drops duplicates case-insensitively', () => {
    expect(parseRequestedNames('A.JPG\nb.jpg; B.JPG,\tC.JPG\n\n')).toEqual({ names: ['A.JPG', 'b.jpg', 'C.JPG'], duplicateCount: 1, items: [
      { photoId: '0', originalFilename: 'A.JPG', notes: [] }, { photoId: '1', originalFilename: 'b.jpg', notes: [] }, { photoId: '2', originalFilename: 'C.JPG', notes: [] }] })
  })
})
