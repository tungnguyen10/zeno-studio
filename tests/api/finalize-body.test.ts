import type { H3Event } from 'h3'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { readFinalizeBody } from '../../server/utils/finalize-body'

const read = (body: unknown) => readFinalizeBody({ body } as unknown as H3Event)

beforeAll(() => {
  vi.stubGlobal('readBody', (event: { body?: unknown }) => Promise.resolve(event.body))
})

describe('finalize body', () => {
  it('passes the confirmed count through, and leaves it out when it is not sent', async () => {
    expect(await read({ include: [], exclude: [], expectedCount: 0 })).toEqual({ include: [], exclude: [], expectedCount: 0 })
    expect((await read({ include: [] })).expectedCount).toBeUndefined()
    expect((await read(null)).expectedCount).toBeUndefined()
  })

  it('passes the confirmed list version through', async () => {
    expect((await read({ expectedVersion: 3 })).expectedVersion).toBe(3)
  })

  for (const expectedVersion of [-1, 1.5, '2', null]) {
    it(`rejects expectedVersion ${JSON.stringify(expectedVersion)}`, async () => {
      await expect(read({ expectedVersion })).rejects.toMatchObject({ statusCode: 400, data: { code: 'request.invalid' } })
    })
  }

  for (const expectedCount of [-1, 1.5, '2', null]) {
    it(`rejects expectedCount ${JSON.stringify(expectedCount)}`, async () => {
      await expect(read({ expectedCount })).rejects.toMatchObject({ statusCode: 400, data: { code: 'request.invalid' } })
    })
  }
})
