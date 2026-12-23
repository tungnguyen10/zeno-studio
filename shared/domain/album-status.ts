import { compareText } from '../i18n/format'
import type { Locale } from '../i18n/locale'

export type AlbumStatus = 'DRAFT' | 'PUBLISHED' | 'FINALIZED' | 'EXPIRED' | 'DELIVERED'
export type AlbumFilter = 'all' | AlbumStatus
export type AlbumSort = 'newest' | 'name' | 'expiry'

export const ALBUM_STATUS_LABELS: Record<AlbumStatus, string> = {
  DRAFT: 'Nháp',
  PUBLISHED: 'Khách đang chọn',
  FINALIZED: 'Đã chốt',
  DELIVERED: 'Đã bàn giao',
  EXPIRED: 'Hết hạn',
}

export const ALBUM_FILTERS: ReadonlyArray<{ value: AlbumFilter; label: string }> = [
  { value: 'all', label: 'Tất cả' },
  { value: 'DRAFT', label: ALBUM_STATUS_LABELS.DRAFT },
  { value: 'PUBLISHED', label: ALBUM_STATUS_LABELS.PUBLISHED },
  { value: 'FINALIZED', label: ALBUM_STATUS_LABELS.FINALIZED },
  { value: 'DELIVERED', label: ALBUM_STATUS_LABELS.DELIVERED },
  { value: 'EXPIRED', label: ALBUM_STATUS_LABELS.EXPIRED },
]

export const WORKFLOW_STEPS = ['Nháp', 'Khách chọn ảnh', 'Đã chốt · Lọc file'] as const

export const EXPIRY_WARNING_DAYS = 3
const DAY_MS = 24 * 60 * 60 * 1000

export interface AlbumTiming {
  status: AlbumStatus
  expiresAt: string | Date
}

// The expiry job lags behind the clock, so an overdue album is shown as expired before it is flipped.
export function effectiveStatus(album: AlbumTiming, now: Date = new Date()): AlbumStatus {
  return album.status !== 'EXPIRED' && new Date(album.expiresAt).getTime() <= now.getTime() ? 'EXPIRED' : album.status
}

export function daysLeft(expiresAt: string | Date, now: Date = new Date()): number {
  return Math.ceil((new Date(expiresAt).getTime() - now.getTime()) / DAY_MS)
}

export function workflowStepIndex(status: AlbumStatus): number | null {
  switch (status) {
    case 'DRAFT': return 0
    case 'PUBLISHED': return 1
    case 'FINALIZED': return 2
    case 'DELIVERED': return 2
    default: return null
  }
}

export type NextStepKind = 'publish' | 'share' | 'finalize' | 'results' | 'detail'

export const NEXT_STEP_LABELS: Record<NextStepKind, string> = {
  publish: 'Xuất bản',
  share: 'Chia sẻ link khách hàng',
  finalize: 'Xem & chốt ảnh',
  results: 'Xem kết quả',
  detail: 'Chi tiết',
}

export interface NextStep {
  kind: NextStepKind
  hint: string
}

export interface NextStepInput {
  status: AlbumStatus
  selectedCount: number
  selectionLimit: number | null
  latestVersionNumber: number | null
}

export function nextStep(album: NextStepInput, can: { publish: boolean; share: boolean }): NextStep {
  switch (album.status) {
    case 'EXPIRED':
      return { kind: 'detail', hint: 'Album đã hết hạn' }
    case 'DRAFT':
      return can.publish
        ? { kind: 'publish', hint: 'Xuất bản để lấy link gửi khách' }
        : { kind: 'detail', hint: 'Chờ quản lý xuất bản' }
    case 'PUBLISHED': {
      if (album.selectedCount > 0) {
        const limit = album.selectionLimit === null ? '' : `/${album.selectionLimit}`
        return { kind: 'finalize', hint: `Khách đã chọn ${album.selectedCount}${limit} ảnh` }
      }
      return { kind: can.share ? 'share' : 'detail', hint: 'Chờ khách chọn ảnh' }
    }
    case 'FINALIZED':
      return { kind: 'results', hint: album.latestVersionNumber ? `Đã chốt phiên bản ${album.latestVersionNumber}; xem kết quả hoặc lọc file` : 'Đã chốt; xem kết quả hoặc lọc file' }
    case 'DELIVERED':
      return { kind: 'results', hint: 'Bộ ảnh lịch sử; xem kết quả hoặc lọc file đã chốt' }
  }
}

function fold(value: string): string {
  return value.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/đ/g, 'd').trim()
}

export function countByFilter(albums: ReadonlyArray<AlbumTiming>, now: Date = new Date()): Record<AlbumFilter, number> {
  const counts: Record<AlbumFilter, number> = { all: albums.length, DRAFT: 0, PUBLISHED: 0, FINALIZED: 0, DELIVERED: 0, EXPIRED: 0 }
  for (const album of albums) counts[effectiveStatus(album, now)]++
  return counts
}

export function filterAlbums<T extends AlbumTiming & { title: string }>(albums: ReadonlyArray<T>, filter: AlbumFilter, query: string, now: Date = new Date()): T[] {
  const needle = fold(query)
  return albums.filter(album =>
    (filter === 'all' || effectiveStatus(album, now) === filter) && (!needle || fold(album.title).includes(needle)))
}

export function sortAlbums<T extends AlbumTiming & { title: string }>(albums: ReadonlyArray<T>, sort: AlbumSort, locale: Locale): T[] {
  if (sort === 'newest') return [...albums]
  return [...albums].sort((a, b) => sort === 'name'
    ? compareText(locale, a.title, b.title)
    : new Date(a.expiresAt).getTime() - new Date(b.expiresAt).getTime())
}
