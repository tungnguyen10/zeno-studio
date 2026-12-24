import { describe, expect, it } from 'vitest'
import { studioListQuery } from '../../app/lib/studio-album'

describe('studioListQuery', () => {
  it('keeps the known list state', () => {
    const query = { view: 'ready', sort: 'expiry', status: 'PUBLISHED', q: 'mai', archived: '1', studio: 's1' }
    expect(studioListQuery(query)).toEqual(query)
  })

  it('drops unknown keys, unknown values, empty text and repeated parameters', () => {
    expect(studioListQuery({ view: 'overview', sort: 'newest', status: 'all', q: '', archived: '0', studio: ['a', 'b'], next: '/x' })).toEqual({})
    expect(studioListQuery({ view: null, status: 'toString', q: ['a'] })).toEqual({})
  })
})
