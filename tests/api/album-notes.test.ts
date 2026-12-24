import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const albumId = '22222222-2222-4222-8222-222222222222'
const token = 'a'.repeat(43)
const mocks = vi.hoisted(() => ({ resolve: vi.fn(), list: vi.fn() }))

vi.mock('../../server/db/pool', () => ({ getAppPool: () => ({ connect: () => Promise.reject(new Error('no database in this test')) }) }))
vi.mock('../../server/albums/access', () => ({ resolveAlbumAccess: mocks.resolve }))
vi.mock('../../server/albums/selection', async original => {
  const actual = await original<typeof import('../../server/albums/selection')>()
  mocks.list.mockImplementation(actual.listPhotoNotes)
  return { ...actual, listPhotoNotes: mocks.list }
})

type Event = { authorization?: string; headers: Record<string, string> }
type Handler = (event: Event) => Promise<unknown>
let notes: Handler
let selection: Handler

beforeAll(async () => {
  vi.stubGlobal('defineEventHandler', (fn: Handler) => fn)
  vi.stubGlobal('getRouterParam', () => albumId)
  vi.stubGlobal('getHeader', (event: Event) => event.authorization)
  vi.stubGlobal('getCookie', () => undefined)
  vi.stubGlobal('getQuery', () => ({}))
  vi.stubGlobal('setHeader', (event: Event, name: string, value: string) => { event.headers[name] = value })
  notes = (await import('../../server/api/album/[albumId]/notes.get')).default as unknown as Handler
  selection = (await import('../../server/api/album/[albumId]/selection.get')).default as unknown as Handler
})

beforeEach(() => { mocks.resolve.mockReset() })

describe('customer note list', () => {
  const failure = (handler: Handler, authorization?: string) => handler({ authorization, headers: {} })
    .then(() => { throw new Error('expected a failure') }, (error: { statusCode: number; message: string; data: unknown }) =>
      ({ statusCode: error.statusCode, message: error.message, data: error.data }))

  it('refuses a request with no session exactly as GET selection does', async () => {
    const expected = await failure(selection)
    expect(expected).toMatchObject({ statusCode: 403, data: { code: 'link.invalid' } })
    expect(await failure(notes)).toEqual(expected)
  })

  it('refuses a customer who has not joined exactly as GET selection does', async () => {
    mocks.resolve.mockResolvedValue({ albumId, scope: 'customer', participantId: null })
    const expected = await failure(selection, `Bearer ${token}`)
    expect(expected).toMatchObject({ statusCode: 403, data: { code: 'selection.joinRequired' } })
    expect(await failure(notes, `Bearer ${token}`)).toEqual(expected)
  })

  it('returns the list for the resolved session without letting it be cached', async () => {
    const access = { albumId, scope: 'customer', participantId: '33333333-3333-4333-8333-333333333333' }
    const body = { notes: [{ photoId: '44444444-4444-4444-8444-444444444444', body: 'Brighter' }] }
    mocks.resolve.mockResolvedValue(access)
    mocks.list.mockResolvedValueOnce(body)
    const event: Event = { authorization: `Bearer ${token}`, headers: {} }
    expect(await notes(event)).toEqual(body)
    expect(mocks.list).toHaveBeenLastCalledWith(expect.anything(), access)
    expect(event.headers['cache-control']).toBe('no-store')
  })
})
