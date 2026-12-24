import type { AlbumStatus } from '~~/shared/domain/album-status'

import type { AnalyticsIdentity } from '~~/shared/domain/analytics'
import type { SelectionLimit } from '~~/shared/domain/selection'

export interface StudioAlbum {
  analytics?: AnalyticsIdentity
  id: string
  title: string
  status: AlbumStatus
  expiresAt: string
  photoCount: number
  selectedCount: number
  selectionLimit: number | null
  limitKind: SelectionLimit['kind']
  limitMin: number | null
  noteCount: number
  previewPhotos: { id: string; sourceFileId: string }[]
  latestVersionNumber: number | null
  archivedAt: string | null
}

export type AlbumManageAction = 'edit' | 'archive' | 'restore' | 'delete'

export const STATUS_BADGE_CLASSES: Record<AlbumStatus, string> = {
  DRAFT: 'bg-skeleton text-muted',
  PUBLISHED: 'bg-tint text-brand',
  FINALIZED: 'bg-brand text-white',
  DELIVERED: 'bg-brand-soft/25 text-brand',
  EXPIRED: 'bg-danger-soft text-danger',
}

export function expiryLabel(status: AlbumStatus, remaining: number): string {
  return status === 'EXPIRED' ? 'Đã hết hạn' : remaining <= 1 ? 'Còn dưới 1 ngày' : `Còn ${remaining} ngày`
}

/** Selection progress for list rows: a percentage only when the album has a selection limit. */
export function selectionProgress(album: Pick<StudioAlbum, 'selectedCount' | 'selectionLimit'>): { text: string; percent: number | null } {
  const limit = album.selectionLimit
  if (!limit) return { text: `${album.selectedCount} đã chọn`, percent: null }
  return { text: `${album.selectedCount}/${limit} đã chọn`, percent: Math.min(100, Math.round(album.selectedCount / limit * 100)) }
}

/** Drafts and albums whose customer link has expired can be deleted; the server enforces the same rule. */
export function albumDeleteLabel(status: AlbumStatus): string | null {
  return status === 'DRAFT' ? 'Xóa bản nháp' : status === 'EXPIRED' ? 'Xóa album' : null
}

export type AlbumMenuItem = { key: AlbumManageAction; label: string; tone?: 'danger' }

/** Studio management actions for one album, shared by the list and the album page. */
export function albumManageItems(status: AlbumStatus, archived: boolean): AlbumMenuItem[] {
  const deleteLabel = albumDeleteLabel(status)
  return [
    ...(status !== 'EXPIRED' ? [{ key: 'edit' as const, label: 'Sửa album' }] : []),
    archived ? { key: 'restore' as const, label: 'Khôi phục' } : { key: 'archive' as const, label: 'Lưu trữ' },
    ...(deleteLabel ? [{ key: 'delete' as const, label: deleteLabel, tone: 'danger' as const }] : []),
  ]
}
