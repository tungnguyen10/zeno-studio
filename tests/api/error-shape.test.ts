import { describe, expect, it } from 'vitest'
import { StudioOperationError } from '../../server/studios/error'
import { studioApi } from '../../server/utils/studio-api'

describe('API error shape', () => {
  it('sends the status, the same message and only the code for a domain error', async () => {
    const error = await studioApi(async () => { throw new StudioOperationError('Album đã hết hạn', 409, 'album.expired') })
      .catch((caught: unknown) => caught)
    expect(error).toMatchObject({ statusCode: 409, statusMessage: 'Album đã hết hạn' })
    expect((error as { data: unknown }).data).toEqual({ code: 'album.expired' })
  })

  it('rethrows an unexpected exception unchanged and without a code', async () => {
    const unexpected = new Error('db secret')
    const error = await studioApi(async () => { throw unexpected }).catch((caught: unknown) => caught)
    expect(error).toBe(unexpected)
    expect(error).not.toHaveProperty('data')
    expect(error).not.toHaveProperty('code')
  })
})
