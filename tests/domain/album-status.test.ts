import { describe, expect, it } from 'vitest'
import {
  ALBUM_FILTERS, ALBUM_STATUS_KEYS, NEXT_STEP_KEYS, WORKFLOW_STEP_KEYS,
  countByFilter, daysLeft, effectiveStatus, filterAlbums, groupAlbums, isExpiringSoon, isReadyToFinalize, nextStep, sortAlbums,
  stripFrames, workflowStepIndex, type AlbumStatus, type ReadinessInput,
} from '../../shared/domain/album-status'
import { loadMessages } from '../../i18n/messages'

const now = new Date('2026-10-17T00:00:00Z')
const inDays = (days: number) => new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString()
const album = (title: string, status: AlbumStatus, days = 10) => ({ title, status, expiresAt: inDays(days) })
const base = { selectedCount: 0, selectionLimit: null, latestVersionNumber: null }
const can = { publish: true, share: true }

describe('album status', () => {
  it('shows an overdue album as expired before the expiry job runs', () => {
    expect(effectiveStatus(album('A', 'PUBLISHED', -1), now)).toBe('EXPIRED')
    expect(effectiveStatus(album('A', 'DELIVERED', -1), now)).toBe('EXPIRED')
    expect(effectiveStatus(album('A', 'PUBLISHED', 1), now)).toBe('PUBLISHED')
  })

  it('rounds the remaining time up to whole days', () => {
    expect(daysLeft(new Date(now.getTime() + 60 * 60 * 1000), now)).toBe(1)
    expect(daysLeft(inDays(3), now)).toBe(3)
    expect(daysLeft(inDays(-2), now)).toBe(-2)
  })

  it('places each status on the workflow', () => {
    expect(['DRAFT', 'PUBLISHED', 'FINALIZED', 'DELIVERED', 'EXPIRED'].map(status => workflowStepIndex(status as AlbumStatus))).toEqual([0, 1, 2, 2, null])
  })

  it('counts and filters albums by effective status and accent-insensitive title', () => {
    const albums = [album('Mai & Quang', 'PUBLISHED'), album('Đám cưới', 'DRAFT'), album('Cũ', 'PUBLISHED', -1)]
    expect(countByFilter(albums, now)).toEqual({ all: 3, DRAFT: 1, PUBLISHED: 1, FINALIZED: 0, DELIVERED: 0, EXPIRED: 1 })
    expect(filterAlbums(albums, 'PUBLISHED', '', now).map(item => item.title)).toEqual(['Mai & Quang'])
    expect(filterAlbums(albums, 'all', 'dam cuoi', now).map(item => item.title)).toEqual(['Đám cưới'])
    expect(filterAlbums(albums, 'EXPIRED', 'xyz', now)).toEqual([])
  })

  it('sorts by name or nearest expiry without mutating newest-first order', () => {
    const albums = [album('Zebra', 'DRAFT', 8), album('Ánh', 'PUBLISHED', 2), album('Mai', 'DRAFT', 5)]
    expect(sortAlbums(albums, 'newest', 'vi').map(item => item.title)).toEqual(['Zebra', 'Ánh', 'Mai'])
    expect(sortAlbums(albums, 'name', 'vi').map(item => item.title)).toEqual(['Ánh', 'Mai', 'Zebra'])
    expect(sortAlbums(albums, 'expiry', 'vi').map(item => item.title)).toEqual(['Ánh', 'Mai', 'Zebra'])
    expect(albums[0]?.title).toBe('Zebra')
  })

  it('sorts names by the rules of the given language', () => {
    const albums = [album('Đa', 'DRAFT'), album('Dz', 'DRAFT')]
    expect(sortAlbums(albums, 'name', 'vi').map(item => item.title)).toEqual(['Dz', 'Đa'])
    expect(sortAlbums(albums, 'name', 'en').map(item => item.title)).toEqual(['Đa', 'Dz'])
  })

})

describe('next step', () => {
  it('asks a publisher to publish a draft and others to wait', () => {
    expect(nextStep({ ...base, status: 'DRAFT' }, can).kind).toBe('publish')
    expect(nextStep({ ...base, status: 'DRAFT' }, { publish: false, share: true }).kind).toBe('detail')
  })

  it('shares a published album until the customer has chosen photos, then asks to finalize', () => {
    expect(nextStep({ ...base, status: 'PUBLISHED' }, can)).toMatchObject({ kind: 'share', hint: { key: 'studio.hint.waiting', params: {} } })
    expect(nextStep({ ...base, status: 'PUBLISHED' }, { publish: false, share: false }).kind).toBe('detail')
    expect(nextStep({ ...base, status: 'PUBLISHED', selectedCount: 12, selectionLimit: 30 }, can))
      .toEqual({ kind: 'finalize', hint: { key: 'studio.hint.chosenOfLimit', params: { count: 12, limit: 30 } } })
    expect(nextStep({ ...base, status: 'PUBLISHED', selectedCount: 5 }, can).hint).toEqual({ key: 'studio.hint.chosen', params: { count: 5 } })
  })

  it('points finalized and delivered albums at the results', () => {
    expect(nextStep({ ...base, status: 'FINALIZED', latestVersionNumber: 2 }, can)).toMatchObject({ kind: 'results', hint: { key: 'studio.hint.finalizedVersion', params: { version: 2 } } })
    expect(nextStep({ ...base, status: 'DELIVERED' }, can).kind).toBe('results')
    expect(nextStep({ ...base, status: 'EXPIRED' }, can).kind).toBe('detail')
  })
})

type Listed = ReadinessInput & { title: string }
const listed = (title: string, over: Partial<Listed> = {}): Listed => ({
  title, status: 'PUBLISHED', expiresAt: inDays(16), archivedAt: null,
  selectedCount: 0, selectionLimit: null, limitKind: 'unlimited', limitMin: null, ...over,
})
const maximum = (selectedCount: number, limit: number, days: number) =>
  listed('max', { limitKind: 'maximum', selectionLimit: limit, selectedCount, expiresAt: inDays(days) })

describe('ready to finalize', () => {
  it('is ready near the deadline or once the upper limit is reached', () => {
    expect(isReadyToFinalize(maximum(45, 50, 2), now)).toBe(true)
    expect(isReadyToFinalize(maximum(28, 40, 3), now)).toBe(true)
    expect(isReadyToFinalize(maximum(4, 20, 16), now)).toBe(false)
    expect(isReadyToFinalize(maximum(20, 20, 16), now)).toBe(true)
  })

  it('never offers a selection that breaks the limit rule', () => {
    const exact = (selectedCount: number, days: number) =>
      listed('exact', { limitKind: 'exact', limitMin: 20, selectionLimit: 20, selectedCount, expiresAt: inDays(days) })
    for (const days of [1, 3, 16]) {
      expect(isReadyToFinalize(exact(19, days), now)).toBe(false)
      expect(isReadyToFinalize(exact(21, days), now)).toBe(false)
    }
    expect(isReadyToFinalize(exact(20, 16), now)).toBe(true)
    expect(isReadyToFinalize(maximum(21, 20, 1), now)).toBe(false)
  })

  it('follows each limit kind', () => {
    const minimum = (selectedCount: number, days: number) => listed('min', { limitKind: 'minimum', limitMin: 10, selectedCount, expiresAt: inDays(days) })
    expect(isReadyToFinalize(minimum(9, 1), now)).toBe(false)
    expect(isReadyToFinalize(minimum(10, 1), now)).toBe(true)
    expect(isReadyToFinalize(minimum(30, 16), now)).toBe(false)

    const range = (selectedCount: number, days: number) =>
      listed('range', { limitKind: 'range', limitMin: 10, selectionLimit: 20, selectedCount, expiresAt: inDays(days) })
    expect(isReadyToFinalize(range(9, 1), now)).toBe(false)
    expect(isReadyToFinalize(range(10, 1), now)).toBe(true)
    expect(isReadyToFinalize(range(10, 16), now)).toBe(false)
    expect(isReadyToFinalize(range(20, 16), now)).toBe(true)
    expect(isReadyToFinalize(range(21, 1), now)).toBe(false)

    expect(isReadyToFinalize(listed('any', { selectedCount: 500 }), now)).toBe(false)
    expect(isReadyToFinalize(listed('any', { selectedCount: 1, expiresAt: inDays(2) }), now)).toBe(true)
  })

  it('needs a chosen photo and an open album that is not archived', () => {
    expect(isReadyToFinalize(listed('none', { expiresAt: inDays(1) }), now)).toBe(false)
    const full: Partial<Listed> = { selectedCount: 5, expiresAt: inDays(1) }
    for (const status of ['DRAFT', 'FINALIZED', 'DELIVERED', 'EXPIRED'] as const) {
      expect(isReadyToFinalize(listed(status, { ...full, status }), now), status).toBe(false)
    }
    expect(isReadyToFinalize(listed('archived', { ...full, archivedAt: inDays(-1) }), now)).toBe(false)
    expect(isReadyToFinalize(listed('overdue', { ...full, expiresAt: inDays(0) }), now)).toBe(false)
  })

  it('draws the time boundary at exactly three days', () => {
    const at = (offset: number) => listed('edge', { selectedCount: 1, expiresAt: new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000 + offset).toISOString() })
    expect(isReadyToFinalize(at(0), now)).toBe(true)
    expect(isExpiringSoon(at(0), now)).toBe(true)
    expect(isReadyToFinalize(at(1), now)).toBe(false)
    expect(isExpiringSoon(at(1), now)).toBe(false)
  })

  it('warns only about open albums', () => {
    expect(isExpiringSoon(listed('none chosen', { expiresAt: inDays(1) }), now)).toBe(true)
    expect(isExpiringSoon(listed('draft', { status: 'DRAFT', expiresAt: inDays(1) }), now)).toBe(false)
    expect(isExpiringSoon(listed('overdue', { expiresAt: inDays(-1) }), now)).toBe(false)
  })
})

describe('strip frames', () => {
  const frames = (selectedCount: number, selectionLimit: number | null) => stripFrames({ selectedCount, selectionLimit })

  it('shows tenths of the upper limit and fills the last frame only when it is reached', () => {
    expect(frames(0, 40)).toEqual({ filled: 0, total: 10 })
    expect(frames(1, 40)).toEqual({ filled: 1, total: 10 })
    expect(frames(28, 40)).toEqual({ filled: 7, total: 10 })
    expect(frames(7, 10)).toEqual({ filled: 7, total: 10 })
    expect(frames(45, 50)).toEqual({ filled: 9, total: 10 })
    expect(frames(49, 50)).toEqual({ filled: 9, total: 10 })
    expect(frames(50, 50)).toEqual({ filled: 10, total: 10 })
    expect(frames(60, 50)).toEqual({ filled: 10, total: 10 })
    expect(frames(3, 3)).toEqual({ filled: 10, total: 10 })
  })

  it('counts photos when there is no upper limit', () => {
    expect(frames(0, null)).toEqual({ filled: 0, total: null })
    expect(frames(4, null)).toEqual({ filled: 4, total: null })
    expect(frames(300, null)).toEqual({ filled: 10, total: null })
    // A limit of zero leaves nothing to measure against.
    expect(frames(0, 0)).toEqual({ filled: 0, total: null })
  })
})

describe('grouping', () => {
  const ready = { selectedCount: 1 }

  it('leads with ready albums, then waiting ones, each by nearest deadline, and keeps finished ones newest first', () => {
    // Input arrives newest first, as the list API returns it.
    const groups = groupAlbums([
      listed('finished new', { status: 'FINALIZED', expiresAt: inDays(20) }),
      listed('ready late', { ...ready, expiresAt: inDays(3) }),
      listed('waiting late', { expiresAt: inDays(12) }),
      listed('draft', { status: 'DRAFT', expiresAt: inDays(8) }),
      listed('ready soon', { ...ready, expiresAt: inDays(1) }),
      listed('waiting soon', { expiresAt: inDays(2) }),
      listed('overdue', { expiresAt: inDays(-1) }),
      listed('delivered', { status: 'DELIVERED' }),
      listed('archived', { ...ready, expiresAt: inDays(1), archivedAt: inDays(-1) }),
      listed('finished old', { status: 'EXPIRED', expiresAt: inDays(-9) }),
    ], now)
    expect(groups.ready.map(item => item.title)).toEqual(['ready soon', 'ready late'])
    expect(groups.waiting.map(item => item.title)).toEqual(['waiting soon', 'draft', 'waiting late'])
    expect(groups.finished.map(item => item.title)).toEqual(['finished new', 'overdue', 'delivered', 'finished old'])
  })

  it('puts every album that is not archived in exactly one group', () => {
    const albums: Listed[] = []
    for (const status of ['DRAFT', 'PUBLISHED', 'FINALIZED', 'DELIVERED', 'EXPIRED'] as const) {
      for (const days of [-1, 0, 2, 3, 4, 16]) {
        for (const selectedCount of [0, 5, 10, 11]) {
          for (const limitKind of ['unlimited', 'exact', 'maximum', 'minimum', 'range'] as const) {
            albums.push(listed(`${status} ${days} ${selectedCount} ${limitKind}`, {
              status, expiresAt: inDays(days), selectedCount, limitKind,
              limitMin: ['exact', 'minimum', 'range'].includes(limitKind) ? 10 : null,
              selectionLimit: ['exact', 'maximum', 'range'].includes(limitKind) ? 10 : null,
            }))
          }
        }
      }
    }
    const groups = groupAlbums(albums, now)
    const grouped = [...groups.ready, ...groups.waiting, ...groups.finished]
    expect(grouped).toHaveLength(albums.length)
    expect(new Set(grouped)).toEqual(new Set(albums))
  })
})

describe('dictionary keys', () => {
  it('has Vietnamese text behind every status, filter, step and hint', async () => {
    const studio = (await loadMessages('vi')).studio
    const text = (key: string) => key.split('.').slice(1).reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], studio)
    expect(Object.values(ALBUM_STATUS_KEYS).map(text)).toEqual(['Nháp', 'Khách đang chọn', 'Đã chốt', 'Đã bàn giao', 'Hết hạn'])
    expect(ALBUM_FILTERS.map(item => text(item.labelKey))).toEqual(['Tất cả', 'Nháp', 'Khách đang chọn', 'Đã chốt', 'Đã bàn giao', 'Hết hạn'])
    expect(WORKFLOW_STEP_KEYS.map(text)).toEqual(['Nháp', 'Khách chọn ảnh', 'Đã chốt · Lọc file'])
    expect(Object.values(NEXT_STEP_KEYS).map(text)).toEqual(['Xuất bản', 'Chia sẻ link khách hàng', 'Xem & chốt ảnh', 'Xem kết quả', 'Chi tiết'])
    const hints = [
      nextStep({ ...base, status: 'EXPIRED' }, can),
      nextStep({ ...base, status: 'DRAFT' }, can),
      nextStep({ ...base, status: 'DRAFT' }, { publish: false, share: false }),
      nextStep({ ...base, status: 'PUBLISHED' }, can),
      nextStep({ ...base, status: 'PUBLISHED', selectedCount: 12, selectionLimit: 30 }, can),
      nextStep({ ...base, status: 'PUBLISHED', selectedCount: 5 }, can),
      nextStep({ ...base, status: 'FINALIZED', latestVersionNumber: 2 }, can),
      nextStep({ ...base, status: 'FINALIZED' }, can),
      nextStep({ ...base, status: 'DELIVERED' }, can),
    ].map(step => text(step.hint.key))
    expect(hints).toEqual([
      'Album đã hết hạn', 'Xuất bản để lấy link gửi khách', 'Chờ quản lý xuất bản', 'Chờ khách chọn ảnh',
      'Khách đã chọn {count}/{limit} ảnh', 'Khách đã chọn {count} ảnh',
      'Đã chốt phiên bản {version}; xem kết quả hoặc lọc file', 'Đã chốt; xem kết quả hoặc lọc file',
      'Bộ ảnh lịch sử; xem kết quả hoặc lọc file đã chốt',
    ])
  })
})
