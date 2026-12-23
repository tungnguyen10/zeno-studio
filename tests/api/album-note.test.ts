import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const photoId = '33333333-3333-4333-8333-333333333333'
const access = { albumId: '22222222-2222-4222-8222-222222222222', scope: 'customer' }
const mocks = vi.hoisted(() => ({ save: vi.fn() }))

vi.mock('../../server/db/pool', () => ({ getAppPool: () => ({}) }))
vi.mock('../../server/albums/selection', () => ({ savePhotoNote: mocks.save }))
vi.mock('../../server/utils/album-api', () => ({ requireAlbumAccess: () => Promise.resolve(access) }))
vi.mock('../../server/utils/studio-api', () => ({ studioApi: (operation: () => Promise<unknown>) => operation() }))

type Event = { body: unknown }
let handler: (event: Event) => Promise<unknown>

beforeAll(async () => {
  vi.stubGlobal('defineEventHandler', (fn: typeof handler) => fn)
  vi.stubGlobal('getRouterParam', () => photoId)
  vi.stubGlobal('readBody', (event: Event) => Promise.resolve(event.body))
  vi.stubGlobal('setHeader', () => {})
  vi.stubGlobal('createError', ({ statusCode, statusMessage }: { statusCode: number; statusMessage: string }) => Object.assign(new Error(statusMessage), { statusCode }))
  handler = (await import('../../server/api/album/[albumId]/notes/[photoId].put')).default as unknown as typeof handler
})

beforeEach(() => { mocks.save.mockReset() })

describe('customer photo note', () => {
  it.each([0, -1, 1.5, '1', null])('rejects %j as the expected cycle without saving', async expectedCycle => {
    await expect(handler({ body: { text: 'Ghi chú', expectedVersion: 0, expectedCycle } }))
      .rejects.toMatchObject({ statusCode: 400, message: 'Vòng chọn không hợp lệ' })
    expect(mocks.save).not.toHaveBeenCalled()
  })

  it('passes the expected cycle to the note save', async () => {
    await handler({ body: { text: 'Ghi chú', expectedVersion: 0, expectedCycle: 2 } })
    expect(mocks.save).toHaveBeenCalledWith({}, access, photoId, 'Ghi chú', 0, 2)
  })

  it('still saves for a page that sends no expected cycle', async () => {
    await handler({ body: { text: 'Ghi chú', expectedVersion: 0 } })
    expect(mocks.save).toHaveBeenCalledWith({}, access, photoId, 'Ghi chú', 0, undefined)
  })
})
