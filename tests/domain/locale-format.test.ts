import { describe, expect, it, vi } from 'vitest'
import { compareText, formatDate, formatNumber } from '../../shared/i18n/format'

const at = '2026-12-23T18:30:00Z'
const saigon = { timeZone: 'Asia/Ho_Chi_Minh', day: 'numeric', month: 'numeric', year: 'numeric' } as const

describe('locale formatting', () => {
  it('writes a date the way each language does', () => {
    expect(formatDate('vi', at, saigon)).toBe('24/12/2026')
    expect(formatDate('en', at, saigon)).toBe('12/24/2026')
    expect(formatDate('ja', at, saigon)).toBe('2026/12/24')
    expect(formatDate('vi', new Date(at), saigon)).toBe('24/12/2026')
  })

  it('keeps the Vietnamese output of a call without options', () => {
    expect(formatDate('vi', at)).toBe(new Date(at).toLocaleDateString('vi-VN'))
  })

  it('groups digits the way each language does', () => {
    expect(formatNumber('vi', 12345)).toBe('12.345')
    expect(formatNumber('en', 12345)).toBe('12,345')
    expect(formatNumber('ja', 12345)).toBe('12,345')
  })

  it('orders names by the rules of the language', () => {
    // Vietnamese treats Đ as a letter after D; English treats it as a D with a mark.
    expect(['Dz', 'Đa'].sort((a, b) => compareText('vi', a, b))).toEqual(['Dz', 'Đa'])
    expect(['Dz', 'Đa'].sort((a, b) => compareText('en', a, b))).toEqual(['Đa', 'Dz'])
  })

  it('builds a formatter once per language and set of options', () => {
    const dates = vi.spyOn(Intl, 'DateTimeFormat')
    const numbers = vi.spyOn(Intl, 'NumberFormat')
    // Options no other test uses, so nothing is built already.
    const options = () => ({ weekday: 'narrow', era: 'narrow' }) as const
    const first = formatDate('en', at, options())
    expect(formatDate('en', at, options())).toBe(first)
    expect(dates).toHaveBeenCalledTimes(1)
    formatDate('ja', at, options())
    formatDate('en', at, { ...options(), timeZone: 'UTC' })
    expect(dates).toHaveBeenCalledTimes(3)
    formatNumber('ja', 1)
    numbers.mockClear()
    formatNumber('ja', 2)
    expect(numbers).not.toHaveBeenCalled()
    vi.restoreAllMocks()
  })
})
