import { albumAnalyticsMetadata, type AnalyticsMetadataOptions, type AlbumAnalyticsMetadata } from '../analytics/identity'
import type { ConnectionPool } from '../db/context'
import { StudioOperationError } from '../studios/error'
import { withManagedAlbum, type AlbumManager } from './manager'
import { CHOSEN, NOTE, queryPhotoPage, type PhotoPage, type PhotoPageOptions } from './photo-page'
import type { DownloadSettings } from '../../shared/domain/download-policy'

export interface StudioAlbumWorkspace extends AlbumAnalyticsMetadata {
  currentCycle: number
  // Goes up with every change the client makes to their picks; finalizing sends it back.
  selectionVersion: number
  id: string
  title: string
  status: string
  expiresAt: Date
  archivedAt: Date | null
  canFinalize: boolean
  hasResults: boolean
  previousCount: number
  settings: { limitKind: string; limitMin: number | null; limitMax: number | null; durationDays: 15 | 30 }
  downloadSettings: DownloadSettings
  canEditDownloadSettings: boolean
  photoCount: number
  selectedCount: number
  // Chosen photos that carry a retouching note.
  noteCount: number
}

export async function getStudioAlbumWorkspace(pool: ConnectionPool, studioId: string, userId: string, albumId: string, metadata: AnalyticsMetadataOptions = {}): Promise<StudioAlbumWorkspace> {
  return getManagedAlbumWorkspace(pool, { kind: 'member', studioId, userId }, albumId, metadata)
}

export async function getManagedAlbumWorkspace(pool: ConnectionPool, manager: AlbumManager, albumId: string, metadata: AnalyticsMetadataOptions = {}): Promise<StudioAlbumWorkspace> {
  return withManagedAlbum(pool, manager, albumId, 'album.view', async (client, session) => {
    const result = await client.query<{ id: string; title: string; status: string; current_cycle: number; expires_at: Date; archived_at: Date | null; limit_kind: string; limit_min: number | null; limit_max: number | null; duration_days: 15 | 30; has_results: boolean; download_enabled: boolean; download_allow_single: boolean; download_allow_selected: boolean; download_allow_all: boolean; download_available_when: DownloadSettings['availableWhen']; selection_version: number | null }>(
      `SELECT a.id, a.title, a.status, a.current_cycle, a.expires_at, a.archived_at, s.limit_kind, s.limit_min, s.limit_max, s.duration_days,
         s.download_enabled, s.download_allow_single, s.download_allow_selected, s.download_allow_all, s.download_available_when,
         EXISTS (SELECT 1 FROM selection_versions v WHERE v.album_id = a.id) AS has_results,
         (SELECT l.version FROM selection_lists l JOIN selection_rounds r ON r.id = l.round_id
            WHERE r.album_id = a.id AND r.cycle = a.current_cycle AND r.round_number = 1 AND l.kind = 'shared') AS selection_version
       FROM albums a JOIN album_settings s ON s.album_id = a.id WHERE a.id = $1`, [albumId])
    const album = result.rows[0]
    if (!album) throw new StudioOperationError('Album không tồn tại', 404, 'album.notFound')
    const counts = await queryPhotoPage(client, albumId, { limit: 1, filter: 'all' })
    const noted = await client.query<{ count: number }>(
      `WITH ${CHOSEN} SELECT count(*)::integer AS count FROM chosen c WHERE ${NOTE} IS NOT NULL`, [albumId])
    const previous = await client.query<{ count: number }>(
      `SELECT (SELECT count(*)::integer FROM selection_version_items i WHERE i.selection_version_id = v.id) AS count
       FROM selection_versions v WHERE v.album_id = $1 ORDER BY v.version_number DESC LIMIT 1`, [albumId])
    return {
      ...albumAnalyticsMetadata(album.id, metadata), currentCycle: album.current_cycle, selectionVersion: album.selection_version ?? 0,
      id: album.id, title: album.title, status: album.status, expiresAt: album.expires_at, archivedAt: album.archived_at,
      canFinalize: session.canFinalize, hasResults: album.has_results,
      previousCount: previous.rows[0]?.count ?? 0,
      settings: { limitKind: album.limit_kind, limitMin: album.limit_min, limitMax: album.limit_max, durationDays: album.duration_days },
      downloadSettings: { enabled: album.download_enabled, allowSingle: album.download_allow_single,
        allowSelected: album.download_allow_selected, allowAll: album.download_allow_all,
        availableWhen: album.download_available_when },
      canEditDownloadSettings: session.canEditDownloadSettings && album.status !== 'EXPIRED' && new Date(album.expires_at).getTime() > Date.now(),
      photoCount: counts.total, selectedCount: counts.selectedCount, noteCount: noted.rows[0]?.count ?? 0,
    }
  })
}

export async function listManagedAlbumPhotos(pool: ConnectionPool, manager: AlbumManager, albumId: string, options: PhotoPageOptions): Promise<PhotoPage> {
  return withManagedAlbum(pool, manager, albumId, 'album.view', client => queryPhotoPage(client, albumId, { ...options, includePrevious: true, includeNotes: true }))
}
