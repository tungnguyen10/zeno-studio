import type { AlbumStatus } from '../../shared/domain/album-status'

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

/** Dictionary key and parameters for how long the customer link still works. */
export function expiryLabel(status: AlbumStatus, remaining: number): { key: string; params: Record<string, number> } {
  const key = status === 'EXPIRED' ? 'expired' : remaining <= 1 ? 'lessThanDay' : 'days'
  return { key: `studio.expiry.${key}`, params: key === 'days' ? { count: remaining } : {} }
}

/** Selection progress for list rows: a percentage only when the album has a selection limit. */
export function selectionProgress(album: Pick<StudioAlbum, 'selectedCount' | 'selectionLimit'>): { key: string; params: Record<string, number>; percent: number | null } {
  const limit = album.selectionLimit
  if (!limit) return { key: 'studio.selection.count', params: { count: album.selectedCount }, percent: null }
  return { key: 'studio.selection.ofLimit', params: { count: album.selectedCount, limit }, percent: Math.min(100, Math.round(album.selectedCount / limit * 100)) }
}

/** Drafts and albums whose customer link has expired can be deleted; the server enforces the same rule. */
export function albumDeleteLabel(status: AlbumStatus): string | null {
  return status === 'DRAFT' ? 'studio.manage.deleteDraft' : status === 'EXPIRED' ? 'studio.manage.delete' : null
}

export type AlbumMenuItem = { key: AlbumManageAction; labelKey: string; tone?: 'danger' }

/** Studio management actions for one album, shared by the list and the album page. */
export function albumManageItems(status: AlbumStatus, archived: boolean): AlbumMenuItem[] {
  const deleteLabel = albumDeleteLabel(status)
  return [
    ...(status !== 'EXPIRED' ? [{ key: 'edit' as const, labelKey: 'studio.manage.edit' }] : []),
    archived ? { key: 'restore' as const, labelKey: 'studio.manage.restore' } : { key: 'archive' as const, labelKey: 'studio.manage.archive' },
    ...(deleteLabel ? [{ key: 'delete' as const, labelKey: deleteLabel, tone: 'danger' as const }] : []),
  ]
}

const LIST_VALUES: Record<string, (value: string) => boolean> = {
  view: value => ['ready', 'expiring', 'all'].includes(value),
  sort: value => ['name', 'expiry'].includes(value),
  status: value => ['DRAFT', 'PUBLISHED', 'FINALIZED', 'DELIVERED', 'EXPIRED'].includes(value),
  q: value => !!value,
  archived: value => value === '1',
  studio: value => !!value,
}

export const STUDIO_LIST_KEYS = Object.keys(LIST_VALUES)

/** The part of a URL query that describes the album list; anything unknown is dropped. */
export function studioListQuery(query: Record<string, unknown>): Record<string, string> {
  return Object.fromEntries(Object.entries(LIST_VALUES).flatMap(([key, known]) => {
    const value = query[key]
    return typeof value === 'string' && known(value) ? [[key, value]] : []
  }))
}

// The results and filter pages only pass the studio along, so the list's state is kept beside the URL.
const RETURN_KEY = 'zeno-studio:album-list'

export function rememberStudioList(query: Record<string, string>): void {
  try { sessionStorage.setItem(RETURN_KEY, JSON.stringify(query)) }
  catch { /* Without storage, going back shows the overview. */ }
}

/** Where "back to albums" leads: the list as it was left, if it was for this studio. */
export function studioListReturn(studioId: string): string {
  let remembered: Record<string, string> = {}
  try { remembered = studioListQuery(JSON.parse(sessionStorage.getItem(RETURN_KEY) ?? '{}')) }
  catch { /* A blocked or damaged entry is ignored. */ }
  return `/studio?${new URLSearchParams(remembered.studio === studioId ? remembered : { studio: studioId })}`
}
