import { beforeAll, describe, expect, it, vi } from 'vitest'
import { StudioOperationError } from '../../server/studios/error'

const albumId = '22222222-2222-4222-8222-222222222222'
const mocks = vi.hoisted(() => ({ overview: vi.fn(), ensure: vi.fn(), resolve: vi.fn() }))

vi.mock('../../server/db/pool', () => ({ getAppPool: () => ({}) }))
vi.mock('../../server/albums/access', () => ({ getAlbumOverview: mocks.overview, resolveAlbumAccess: mocks.resolve }))
vi.mock('../../server/studios/studio', () => ({ ensureStudio: mocks.ensure }))
vi.mock('../../server/utils/album-api', () => ({
  albumIdParam: () => albumId,
  requireAlbumAccess: () => Promise.resolve({ albumId, scope: 'customer' }),
  setAlbumCookie: () => {},
}))
vi.mock('../../server/utils/require-studio-user', () => ({ requireStudioUser: () => Promise.resolve({ id: 'owner', name: 'Owner' }) }))

type Handler = (event: { body?: unknown }) => Promise<unknown>
let overview: Handler
let bootstrap: Handler
let exchange: Handler

beforeAll(async () => {
  vi.stubGlobal('defineEventHandler', (fn: Handler) => fn)
  vi.stubGlobal('readBody', (event: { body?: unknown }) => Promise.resolve(event.body))
  vi.stubGlobal('setHeader', () => {})
  vi.stubGlobal('useRuntimeConfig', () => ({}))
  overview = (await import('../../server/api/album/[albumId]/access.get')).default as unknown as Handler
  bootstrap = (await import('../../server/api/studio/bootstrap.post')).default as unknown as Handler
  exchange = (await import('../../server/api/album/[albumId]/access.post')).default as unknown as Handler
})

describe('domain errors at the HTTP boundary', () => {
  it('keeps status, message and code when the album overview is unavailable', async () => {
    mocks.overview.mockRejectedValueOnce(new StudioOperationError('Album không còn truy cập được', 410, 'album.unavailable'))
    await expect(overview({})).rejects.toMatchObject({
      statusCode: 410, statusMessage: 'Album không còn truy cập được', data: { code: 'album.unavailable' },
    })
  })

  it('keeps status, message and code when the studio cannot be bootstrapped', async () => {
    mocks.ensure.mockRejectedValueOnce(new StudioOperationError('Studio name must be 1–120 characters', 400, 'studio.nameInvalid'))
    await expect(bootstrap({})).rejects.toMatchObject({
      statusCode: 400, statusMessage: 'Studio name must be 1–120 characters', data: { code: 'studio.nameInvalid' },
    })
  })

  it('codes an invalid customer link as link.invalid', async () => {
    mocks.resolve.mockResolvedValueOnce(null)
    await expect(exchange({ body: { token: 'a'.repeat(43) } })).rejects.toMatchObject({ statusCode: 403, data: { code: 'link.invalid' } })
  })
})
