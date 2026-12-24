import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ list: vi.fn() }))

vi.mock('../../server/db/pool', () => ({ getAppPool: () => ({}) }))
vi.mock('../../server/albums/access', () => ({ listAlbumPhotos: mocks.list }))
vi.mock('../../server/utils/album-api', () => ({ requireAlbumAccess: () => Promise.resolve({ albumId: 'a', scope: 'customer' }) }))
vi.mock('../../server/utils/studio-api', () => ({ studioApi: (operation: () => Promise<unknown>) => operation() }))

type Event = { query: Record<string, string> }
let handler: (event: Event) => Promise<unknown>

beforeAll(async () => {
  vi.stubGlobal('defineEventHandler', (fn: typeof handler) => fn)
  vi.stubGlobal('getQuery', (event: Event) => event.query)
  vi.stubGlobal('setHeader', () => {})
  handler = (await import('../../server/api/album/[albumId]/photos.get')).default as unknown as typeof handler
})

beforeEach(() => { mocks.list.mockReset() })

describe('customer photo filters', () => {
  it.each(['noted', 'previous'])('rejects %s without reading photos', async filter => {
    await expect(handler({ query: { filter } })).rejects.toMatchObject({ statusCode: 400 })
    expect(mocks.list).not.toHaveBeenCalled()
  })

  it('still pages the chosen photos', async () => {
    await handler({ query: { filter: 'selected' } })
    expect(mocks.list).toHaveBeenCalledWith({}, expect.anything(), 60, undefined, 'selected')
  })
})

describe('managed photo filters', () => {
  it('accept the notes filter', async () => {
    const { readPhotoPageQuery } = await import('../../server/albums/photo-page')
    expect(readPhotoPageQuery({ filter: 'noted' }, 120, true)).toMatchObject({ filter: 'noted', limit: 120 })
  })
})
