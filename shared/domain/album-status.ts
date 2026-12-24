import { compareText } from '../i18n/format'
import type { Locale } from '../i18n/locale'
import { canFinalizeSelection, type SelectionLimit } from './selection'

export type AlbumStatus = 'DRAFT' | 'PUBLISHED' | 'FINALIZED' | 'EXPIRED' | 'DELIVERED'
export type AlbumFilter = 'all' | AlbumStatus
export type AlbumSort = 'newest' | 'name' | 'expiry'

// Text lives in the dictionaries: this module only names the keys.
export const ALBUM_STATUS_KEYS: Record<AlbumStatus, string> = {
  DRAFT: 'studio.status.DRAFT',
  PUBLISHED: 'studio.status.PUBLISHED',
  FINALIZED: 'studio.status.FINALIZED',
  DELIVERED: 'studio.status.DELIVERED',
  EXPIRED: 'studio.status.EXPIRED',
}

export const ALBUM_FILTERS: ReadonlyArray<{ value: AlbumFilter; labelKey: string }> = [
  { value: 'all', labelKey: 'studio.filter.all' },
  { value: 'DRAFT', labelKey: ALBUM_STATUS_KEYS.DRAFT },
  { value: 'PUBLISHED', labelKey: ALBUM_STATUS_KEYS.PUBLISHED },
  { value: 'FINALIZED', labelKey: ALBUM_STATUS_KEYS.FINALIZED },
  { value: 'DELIVERED', labelKey: ALBUM_STATUS_KEYS.DELIVERED },
  { value: 'EXPIRED', labelKey: ALBUM_STATUS_KEYS.EXPIRED },
]

export const WORKFLOW_STEP_KEYS = ['studio.workflow.draft', 'studio.workflow.picking', 'studio.workflow.finalized'] as const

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

export const NEXT_STEP_KEYS: Record<NextStepKind, string> = {
  publish: 'studio.step.publish',
  share: 'studio.step.share',
  finalize: 'studio.step.finalize',
  results: 'studio.step.results',
  detail: 'studio.step.detail',
}

export interface NextStep {
  kind: NextStepKind
  hint: { key: string; params: Record<string, number> }
}

export interface NextStepInput {
  status: AlbumStatus
  selectedCount: number
  selectionLimit: number | null
  latestVersionNumber: number | null
}

function step(kind: NextStepKind, hint: string, params: Record<string, number> = {}): NextStep {
  return { kind, hint: { key: `studio.hint.${hint}`, params } }
}

export function nextStep(album: NextStepInput, can: { publish: boolean; share: boolean }): NextStep {
  switch (album.status) {
    case 'EXPIRED':
      return step('detail', 'expired')
    case 'DRAFT':
      return can.publish ? step('publish', 'publishToShare') : step('detail', 'awaitingPublish')
    case 'PUBLISHED':
      if (album.selectedCount > 0) {
        return album.selectionLimit === null
          ? step('finalize', 'chosen', { count: album.selectedCount })
          : step('finalize', 'chosenOfLimit', { count: album.selectedCount, limit: album.selectionLimit })
      }
      return step(can.share ? 'share' : 'detail', 'waiting')
    case 'FINALIZED':
      return album.latestVersionNumber
        ? step('results', 'finalizedVersion', { version: album.latestVersionNumber })
        : step('results', 'finalized')
    case 'DELIVERED':
      return step('results', 'delivered')
  }
}

export interface ReadinessInput extends AlbumTiming {
  archivedAt: string | Date | null
  selectedCount: number
  // Upper bound of the selection limit, or null when there is none.
  selectionLimit: number | null
  limitKind: SelectionLimit['kind']
  limitMin: number | null
}

function limitRule({ limitKind, limitMin, selectionLimit }: ReadinessInput): SelectionLimit {
  if (limitKind === 'unlimited') return { kind: limitKind }
  if (limitKind === 'range') return { kind: limitKind, min: limitMin!, max: selectionLimit! }
  return { kind: limitKind, count: limitKind === 'minimum' ? limitMin! : selectionLimit! }
}

export function isExpiringSoon(album: AlbumTiming, now: Date = new Date()): boolean {
  return effectiveStatus(album, now) === 'PUBLISHED' && daysLeft(album.expiresAt, now) <= EXPIRY_WARNING_DAYS
}

/** The studio can finalize now and has a reason to: the list is full or the deadline is near. */
export function isReadyToFinalize(album: ReadinessInput, now: Date = new Date()): boolean {
  if (effectiveStatus(album, now) !== 'PUBLISHED' || album.archivedAt || album.selectedCount < 1) return false
  if (!canFinalizeSelection(limitRule(album), album.selectedCount)) return false
  const full = album.selectionLimit !== null && album.selectedCount >= album.selectionLimit
  return full || isExpiringSoon(album, now)
}

/** The ten frames of an album strip. `total` is null when there is no upper limit to measure against. */
export function stripFrames(album: { selectedCount: number; selectionLimit: number | null }): { filled: number; total: 10 | null } {
  const { selectedCount, selectionLimit } = album
  if (!selectionLimit) return { filled: Math.min(10, selectedCount), total: null }
  // The last frame means the limit is reached, so rounding up must not fill it early.
  const filled = selectedCount >= selectionLimit ? 10 : Math.min(9, Math.ceil(selectedCount * 10 / selectionLimit))
  return { filled, total: 10 }
}

/** Expects the list's newest-first order, which `finished` keeps. Archived albums are left out. */
export function groupAlbums<T extends ReadinessInput>(albums: ReadonlyArray<T>, now: Date = new Date()): { ready: T[]; waiting: T[]; finished: T[] } {
  const ready: T[] = []
  const waiting: T[] = []
  const finished: T[] = []
  for (const album of albums) {
    if (album.archivedAt) continue
    const status = effectiveStatus(album, now)
    if (status !== 'DRAFT' && status !== 'PUBLISHED') finished.push(album)
    else if (isReadyToFinalize(album, now)) ready.push(album)
    else waiting.push(album)
  }
  const nearestFirst = (a: T, b: T) => new Date(a.expiresAt).getTime() - new Date(b.expiresAt).getTime()
  return { ready: ready.sort(nearestFirst), waiting: waiting.sort(nearestFirst), finished }
}

function fold(value: string): string {
  return value.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/\u0111/g, 'd').trim()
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
