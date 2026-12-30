import { afterEach, expect, it, vi } from 'vitest'
import { albumExpiry, vietnamDate } from '../../shared/domain/album-expiry'

afterEach(() => vi.useRealTimers())

it('keeps today available through the end of the Vietnam calendar day', () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2028-02-28T17:00:00Z'))
  expect(vietnamDate(new Date())).toBe('2028-02-29')
  expect(albumExpiry('2028-02-29')?.toISOString()).toBe('2028-02-29T16:59:59.999Z')
  for (const invalid of ['2028-02-28', '2028-02-30', '2029-02-29', '2028-3-01', '2028-03-01T00:00:00Z']) {
    expect(albumExpiry(invalid)).toBeNull()
  }
})
