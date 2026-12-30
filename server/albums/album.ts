import { albumAnalyticsMetadata, type AnalyticsMetadataOptions, type AlbumAnalyticsMetadata } from '../analytics/identity'
import { albumExpiry } from '../../shared/domain/album-expiry'
import { randomUUID } from 'node:crypto'
import { recordStudioMetric } from '../analytics/studio-writer'
import { withDatabaseContext, type ConnectionPool, type QueryClient } from '../db/context'
import { DriveSourceError, InvalidDriveFolderLinkError, parseGoogleDriveFolderLink } from '../photo-sources/google-drive'
import type { PhotoSourceAdapter, SourcePhoto } from '../photo-sources/photo-source'
import { issueAccessToken } from '../security/access-token'
import { StudioOperationError } from '../studios/error'
import { canPerform, type Role } from '../../shared/domain/workflow'
import type { SelectionLimit } from '../../shared/domain/selection'

export type PreviewPhoto = {
  id: string
  sourceFileId: string
}

export interface AlbumSummary extends AlbumAnalyticsMetadata {
  id: string
  title: string
  status: 'DRAFT' | 'PUBLISHED' | 'FINALIZED' | 'EXPIRED' | 'DELIVERED'
  expiresAt: Date
  photoCount: number
  // Customer's shared list in the current cycle; 0 when the caller's role cannot read selections.
  selectedCount: number
  // Upper bound of the selection limit, or null when there is none.
  selectionLimit: number | null
  limitKind: SelectionLimit['kind']
  limitMin: number | null
  // Non-empty notes on the photos chosen in the current cycle.
  noteCount: number
  // While the customer is choosing: up to 10 chosen photos in album order. Otherwise the first photo, as a cover.
  previewPhotos: PreviewPhoto[]
  latestVersionNumber: number | null
  archivedAt: Date | null
}

export interface CreateAlbumInput {
  studioId: string
  userId: string
  folderUrl: string
  title: string
  expiresInDays: 15 | 30
  limit: SelectionLimit
}

async function requireAlbumPermission(client: QueryClient, studioId: string, userId: string, action: 'album.create' | 'album.view' | 'album.publish' | 'album.settings'): Promise<void> {
  const result = await client.query<{ role: Role }>('SELECT role FROM studio_members WHERE studio_id = $1 AND user_id = $2', [studioId, userId])
  if (!result.rows[0] || !canPerform(result.rows[0].role, action)) throw new StudioOperationError('Không có quyền thao tác album', 403, 'permission.denied')
}

function limitBounds(limit: SelectionLimit): { minimum: number | null; maximum: number | null } {
  return {
    minimum: limit.kind === 'range' ? limit.min : limit.kind === 'minimum' || limit.kind === 'exact' ? limit.count : null,
    maximum: limit.kind === 'range' ? limit.max : limit.kind === 'maximum' || limit.kind === 'exact' ? limit.count : null,
  }
}

export function validateAlbumInput(input: Pick<CreateAlbumInput, 'title' | 'expiresInDays' | 'limit'>): void {
  if (!input.title.trim() || input.title.trim().length > 150) throw new StudioOperationError('Tên album phải dài 1–150 ký tự', 400, 'album.titleInvalid')
  if (input.expiresInDays !== 15 && input.expiresInDays !== 30) throw new StudioOperationError('Hạn album phải là 15 hoặc 30 ngày', 400, 'album.expiryInvalid')
  const limit = input.limit
  if (!limit || !['unlimited', 'maximum', 'minimum', 'exact', 'range'].includes(limit.kind)) {
    throw new StudioOperationError('Giới hạn chọn không hợp lệ', 400, 'album.limitInvalid')
  }
  if (limit.kind === 'unlimited') return
  if (limit.kind === 'range') {
    if (!Number.isInteger(limit.min) || !Number.isInteger(limit.max) || limit.min < 0 || limit.max < limit.min) throw new StudioOperationError('Giới hạn chọn không hợp lệ', 400, 'album.limitInvalid')
  } else if (!Number.isInteger(limit.count) || limit.count < 0) throw new StudioOperationError('Giới hạn chọn không hợp lệ', 400, 'album.limitInvalid')
}

export async function collectPhotos(source: PhotoSourceAdapter, folder: ReturnType<typeof parseGoogleDriveFolderLink>): Promise<SourcePhoto[]> {
  const photos: SourcePhoto[] = []
  const seenIds = new Set<string>()
  const seenPages = new Set<string>()
  let pageToken: string | undefined
  do {
    let page
    try { page = await source.listPhotos(folder, pageToken) }
    catch (error) {
      if (!(error instanceof DriveSourceError)) throw error
      const quotaReasons = new Set(['rateLimitExceeded', 'userRateLimitExceeded', 'dailyLimitExceeded', 'quotaExceeded', 'RESOURCE_EXHAUSTED'])
      if (error.status === 429 || (error.reason && quotaReasons.has(error.reason))) {
        throw new StudioOperationError('Google Drive đang giới hạn truy cập. Vui lòng thử lại sau.', 503, 'drive.busy')
      }
      if (error.reason?.startsWith('API_KEY_') || error.reason === 'SERVICE_DISABLED' || error.reason === 'accessNotConfigured') {
        throw new StudioOperationError('Không kết nối được Google Drive. Cấu hình API key cần được kiểm tra.', 503, 'drive.unavailable')
      }
      if (error.status === 403 || error.status === 404) {
        throw new StudioOperationError('Không đọc được thư mục Drive. Hãy kiểm tra quyền “Bất kỳ ai có đường liên kết” và thử lại.', 422, 'drive.noAccess')
      }
      if (error.status === 400 || error.status === 401) {
        throw new StudioOperationError('Không kết nối được Google Drive. Cấu hình API key cần được kiểm tra.', 503, 'drive.unavailable')
      }
      throw new StudioOperationError('Google Drive tạm thời không phản hồi. Vui lòng thử lại sau.', 502, 'drive.unavailable')
    }
    for (const photo of page.items) {
      if (!seenIds.has(photo.id)) { seenIds.add(photo.id); photos.push(photo) }
      if (photos.length > 10000) throw new StudioOperationError('Album vượt giới hạn 10.000 ảnh', 400, 'drive.tooManyPhotos')
    }
    pageToken = page.nextPageToken
    if (pageToken) {
      if (seenPages.has(pageToken)) throw new Error('Google Drive pagination token repeated')
      seenPages.add(pageToken)
    }
  } while (pageToken)
  if (!photos.length) throw new StudioOperationError('Thư mục Drive không có ảnh có thể sử dụng', 400, 'drive.empty')
  // Plain code-point order, matching migration 018 (COLLATE "C"); Drive returns files in no stable order.
  return photos.sort((a, b) => (a.filename < b.filename ? -1 : a.filename > b.filename ? 1 : 0))
}

export async function createAlbum(pool: ConnectionPool, source: PhotoSourceAdapter, input: CreateAlbumInput, metadata: AnalyticsMetadataOptions = {}): Promise<AlbumSummary> {
  validateAlbumInput(input)
  let folder: ReturnType<typeof parseGoogleDriveFolderLink>
  try { folder = parseGoogleDriveFolderLink(input.folderUrl) }
  catch (error) {
    if (error instanceof InvalidDriveFolderLinkError) throw new StudioOperationError(error.message, 400, 'drive.linkInvalid')
    throw error
  }
  await withDatabaseContext(pool, { studioId: input.studioId, userId: input.userId, scope: 'member' },
    client => requireAlbumPermission(client, input.studioId, input.userId, 'album.create'))
  const photos = await collectPhotos(source, folder)
  const id = randomUUID()
  let expiresAt: Date
  let cover: PreviewPhoto[] = []
  await withDatabaseContext(pool, { studioId: input.studioId, userId: input.userId, scope: 'member' }, async client => {
    await requireAlbumPermission(client, input.studioId, input.userId, 'album.create')
    expiresAt = await insertAlbumRecords(client, input.studioId, id, folder, photos, input, false)
    const first = await client.query<PreviewPhoto>(
      'SELECT id, source_file_id AS "sourceFileId" FROM photos WHERE album_id = $1 ORDER BY sort_order, id LIMIT 1', [id])
    cover = first.rows
  })
  const limit = input.limit
  const { minimum, maximum } = limitBounds(limit)
  return {
    ...albumAnalyticsMetadata(id, metadata), id, title: input.title.trim(), status: 'DRAFT', expiresAt: expiresAt!, photoCount: photos.length,
    selectedCount: 0, selectionLimit: maximum, limitKind: limit.kind, limitMin: minimum, noteCount: 0, previewPhotos: cover,
    latestVersionNumber: null, archivedAt: null,
  }
}

export async function insertAlbumRecords(
  client: QueryClient, studioId: string, albumId: string, folder: ReturnType<typeof parseGoogleDriveFolderLink>,
  photos: SourcePhoto[], input: Pick<CreateAlbumInput, 'title' | 'expiresInDays' | 'limit'>,
  published: boolean,
): Promise<Date> {
  const sourceId = randomUUID()
  const roundId = randomUUID()
  const expiresAt = new Date(Date.now() + input.expiresInDays * 24 * 60 * 60 * 1000)
  const limit = input.limit
  const { minimum, maximum } = limitBounds(limit)
  await client.query('INSERT INTO albums (id, studio_id, title, status, expires_at, published_at) VALUES ($1, $2, $3, $4, $5, $6)',
    [albumId, studioId, input.title.trim(), published ? 'PUBLISHED' : 'DRAFT', expiresAt, published ? new Date() : null])
  await client.query(
    'INSERT INTO album_settings (album_id, limit_kind, limit_min, limit_max, duration_days) VALUES ($1, $2, $3, $4, $5)',
    [albumId, limit.kind, minimum, maximum, input.expiresInDays],
  )
  await client.query('INSERT INTO photo_sources (id, album_id, kind, folder_id, resource_key, sync_status, last_sync_at) VALUES ($1, $2, $3, $4, $5, $6, now())',
    [sourceId, albumId, 'google_drive', folder.folderId, folder.resourceKey ?? null, 'READY'])
  for (let start = 0; start < photos.length; start += 250) {
    const batch = photos.slice(start, start + 250)
    const values: unknown[] = []
    const placeholders = batch.map((photo, offset) => {
      const base = offset * 14
      values.push(randomUUID(), albumId, sourceId, photo.id, photo.filename, photo.mimeType,
        photo.resourceKey ?? null, photo.width ?? null, photo.height ?? null, start + offset,
        photo.thumbnailLink ?? null, photo.thumbnailLink ? new Date() : null,
        photo.sizeBytes ?? null, photo.md5Checksum ?? null)
      return `(${Array.from({ length: 14 }, (_, column) => `$${base + column + 1}`).join(', ')})`
    })
    await client.query(
      `INSERT INTO photos (id, album_id, source_id, source_file_id, filename, mime_type, resource_key, width, height, sort_order, thumbnail_url, thumbnail_checked_at, source_size_bytes, source_md5_checksum) VALUES ${placeholders.join(', ')}`,
      values,
    )
  }
  await client.query('INSERT INTO selection_rounds (id, album_id, round_number) VALUES ($1, $2, 1)', [roundId, albumId])
  await client.query('INSERT INTO selection_lists (id, album_id, round_id, kind) VALUES ($1, $2, $3, $4)', [randomUUID(), albumId, roundId, 'shared'])
  await recordStudioMetric(client, studioId, albumId, 'album_created')
  return expiresAt
}

export async function getStudioAlbums(pool: ConnectionPool, studioId: string, userId: string, metadata: AnalyticsMetadataOptions = {}): Promise<AlbumSummary[]> {
  return withDatabaseContext(pool, { studioId, userId, scope: 'member' }, async client => {
    await requireAlbumPermission(client, studioId, userId, 'album.view')
    // One query for the whole list. Selections and notes come through row-level security,
    // so a caller who may not read them gets 0 and no chosen photos.
    const result = await client.query<{ id: string; title: string; status: AlbumSummary['status']; expires_at: Date; archived_at: Date | null; photo_count: number; selected_count: number; note_count: number; limit_kind: SelectionLimit['kind']; limit_min: number | null; limit_max: number | null; latest_version: number | null; preview_photos: PreviewPhoto[] }>(
      `WITH listed AS (
         SELECT id, title, status, expires_at, archived_at, created_at, current_cycle,
           status = 'PUBLISHED' AND expires_at > now() AS picking
         FROM albums WHERE studio_id = $1
       ), chosen AS (
         SELECT s.album_id, s.photo_id, a.picking FROM listed a
         JOIN selections s ON s.album_id = a.id
         JOIN selection_lists l ON l.id = s.list_id
         JOIN selection_rounds r ON r.id = l.round_id
         WHERE l.kind = 'shared' AND r.round_number = 1 AND r.cycle = a.current_cycle
       ), picked AS (
         SELECT album_id, count(*)::integer AS selected_count FROM chosen GROUP BY album_id
       ), previews AS (
         -- Only an album still being picked shows the chosen photos, so only those are ranked.
         SELECT album_id,
           json_agg(json_build_object('id', id, 'sourceFileId', source_file_id) ORDER BY position) AS photos
         FROM (
           SELECT c.album_id, p.id, p.source_file_id,
             row_number() OVER (PARTITION BY c.album_id ORDER BY p.sort_order, p.id) AS position
           FROM chosen c JOIN photos p ON p.id = c.photo_id
           WHERE c.picking
         ) ordered
         WHERE position <= 10
         GROUP BY album_id
       ), noted AS (
         -- Photos with a note, as on the album page: two people writing on one photo still make one.
         SELECT c.album_id, count(DISTINCT c.photo_id)::integer AS note_count
         FROM chosen c JOIN photo_notes n ON n.photo_id = c.photo_id
         WHERE n.body <> ''
         GROUP BY c.album_id
       )
       SELECT a.id, a.title, a.status, a.expires_at, a.archived_at,
         (SELECT count(*)::integer FROM photos p WHERE p.album_id = a.id) AS photo_count,
         COALESCE(picked.selected_count, 0) AS selected_count,
         COALESCE(noted.note_count, 0) AS note_count,
         st.limit_kind, st.limit_min, st.limit_max,
         (SELECT max(v.version_number)::integer FROM selection_versions v WHERE v.album_id = a.id) AS latest_version,
         CASE WHEN a.picking THEN COALESCE(previews.photos, '[]'::json)
           ELSE COALESCE((SELECT json_agg(json_build_object('id', f.id, 'sourceFileId', f.source_file_id))
             FROM (SELECT id, source_file_id FROM photos WHERE album_id = a.id ORDER BY sort_order, id LIMIT 1) f), '[]'::json)
         END AS preview_photos
       FROM listed a
       LEFT JOIN album_settings st ON st.album_id = a.id
       LEFT JOIN picked ON picked.album_id = a.id
       LEFT JOIN previews ON previews.album_id = a.id
       LEFT JOIN noted ON noted.album_id = a.id
       ORDER BY a.created_at DESC`, [studioId])
    return result.rows.map(row => ({
      ...albumAnalyticsMetadata(row.id, metadata), id: row.id, title: row.title, status: row.status, expiresAt: row.expires_at, photoCount: row.photo_count,
      selectedCount: row.selected_count, selectionLimit: row.limit_max, limitKind: row.limit_kind, limitMin: row.limit_min,
      noteCount: row.note_count, previewPhotos: row.preview_photos, latestVersionNumber: row.latest_version, archivedAt: row.archived_at,
    }))
  })
}

export interface UpdateStudioAlbumInput {
  title: string
  expiresOn?: string
  expiresInDays?: 15 | 30
  limit?: SelectionLimit
}

export async function updateStudioAlbum(pool: ConnectionPool, studioId: string, userId: string, albumId: string, input: UpdateStudioAlbumInput): Promise<void> {
  if (!input.title?.trim() || input.title.trim().length > 150) throw new StudioOperationError('Tên album phải dài 1–150 ký tự', 400, 'album.titleInvalid')
  const expiry = input.expiresOn === undefined ? null : albumExpiry(input.expiresOn)
  if (input.expiresOn !== undefined && (!expiry || input.expiresInDays !== undefined)) throw new StudioOperationError('Invalid expiry date', 400, 'album.dateInvalid')
  if (input.expiresInDays !== undefined && input.expiresInDays !== 15 && input.expiresInDays !== 30) throw new StudioOperationError('Hạn album phải là 15 hoặc 30 ngày', 400, 'album.expiryInvalid')
  if (input.limit !== undefined) validateAlbumInput({ title: input.title, expiresInDays: input.expiresInDays ?? 15, limit: input.limit })
  await withDatabaseContext(pool, { studioId, userId, scope: 'member' }, async client => {
    await requireAlbumPermission(client, studioId, userId, 'album.settings')
    const result = await client.query<{ status: AlbumSummary['status']; active: boolean }>(
      'SELECT status, expires_at > now() AS active FROM albums WHERE id = $1 AND studio_id = $2 FOR NO KEY UPDATE', [albumId, studioId])
    const album = result.rows[0]
    if (!album) throw new StudioOperationError('Album không tồn tại', 404, 'album.notFound')
    if (!album.active || album.status === 'EXPIRED') throw new StudioOperationError('Album đã hết hạn', 409, 'album.expired')
    if ((input.expiresInDays !== undefined && album.status !== 'DRAFT') ||
        (expiry && album.status !== 'PUBLISHED') ||
        (input.limit && album.status !== 'DRAFT' && album.status !== 'PUBLISHED')) {
      throw new StudioOperationError('Chỉ có thể sửa giới hạn và hạn của album nháp', 409, 'album.editLocked')
    }
    await client.query('UPDATE albums SET title = $1, updated_at = now() WHERE id = $2', [input.title.trim(), albumId])
    if (expiry) await client.query('UPDATE albums SET expires_at = $1 WHERE id = $2', [expiry, albumId])
    if (input.expiresInDays !== undefined) {
      await client.query("UPDATE albums SET expires_at = created_at + ($1::integer * interval '1 day') WHERE id = $2", [input.expiresInDays, albumId])
      await client.query('UPDATE album_settings SET duration_days = $1 WHERE album_id = $2', [input.expiresInDays, albumId])
    }
    if (input.limit !== undefined) {
      const limit = input.limit
      const { minimum, maximum } = limitBounds(limit)
      if (album.status === 'PUBLISHED' && maximum !== null) {
        const list = await client.query<{ id: string }>(`
          SELECT l.id FROM selection_lists l JOIN selection_rounds r ON r.id = l.round_id
          JOIN albums a ON a.id = r.album_id WHERE a.id = $1 AND r.cycle = a.current_cycle
          AND r.round_number = 1 AND r.status = 'OPEN' AND l.kind = 'shared' FOR UPDATE OF l`, [albumId])
        if (!list.rows[0]) throw new StudioOperationError('Selection closed', 409, 'selection.closed')
        const result = await client.query<{ count: number }>('SELECT count(*)::int AS count FROM selections WHERE list_id = $1', [list.rows[0].id])
        const selectedCount = result.rows[0]!.count
        if (maximum < selectedCount) throw new StudioOperationError('Limit below selected count', 409, 'album.limitBelowSelected', selectedCount)
      }
      await client.query('UPDATE album_settings SET limit_kind = $1, limit_min = $2, limit_max = $3 WHERE album_id = $4', [limit.kind, minimum, maximum, albumId])
    }
  })
}

async function setArchived(pool: ConnectionPool, studioId: string, userId: string, albumId: string, archived: boolean): Promise<void> {
  await withDatabaseContext(pool, { studioId, userId, scope: 'member' }, async client => {
    await requireAlbumPermission(client, studioId, userId, 'album.settings')
    const result = await client.query<{ id: string }>('SELECT id FROM albums WHERE id = $1 AND studio_id = $2 FOR UPDATE', [albumId, studioId])
    if (!result.rows[0]) throw new StudioOperationError('Album không tồn tại', 404, 'album.notFound')
    await client.query('UPDATE albums SET archived_at = CASE WHEN $1::boolean THEN now() ELSE NULL END, updated_at = now() WHERE id = $2', [archived, albumId])
  })
}

export const archiveStudioAlbum = (pool: ConnectionPool, studioId: string, userId: string, albumId: string): Promise<void> =>
  setArchived(pool, studioId, userId, albumId, true)

export const restoreStudioAlbum = (pool: ConnectionPool, studioId: string, userId: string, albumId: string): Promise<void> =>
  setArchived(pool, studioId, userId, albumId, false)

/** Deletes an album that holds no live customer work: an unpublished draft, or an album whose customer link has expired. */
export async function deleteStudioAlbum(pool: ConnectionPool, studioId: string, userId: string, albumId: string): Promise<void> {
  await withDatabaseContext(pool, { studioId, userId, scope: 'member' }, async client => {
    await requireAlbumPermission(client, studioId, userId, 'album.settings')
    const result = await client.query<{ status: string; published_at: Date | null; expired: boolean }>(
      'SELECT status, published_at, expires_at <= now() AS expired FROM albums WHERE id = $1 AND studio_id = $2 FOR UPDATE', [albumId, studioId])
    const album = result.rows[0]
    if (!album) throw new StudioOperationError('Album không tồn tại', 404, 'album.notFound')
    const draft = album.status === 'DRAFT' && !album.published_at
    const expired = album.status === 'EXPIRED' || album.expired
    if (!draft && !expired) throw new StudioOperationError('Chỉ có thể xóa album nháp chưa xuất bản hoặc album đã hết hạn', 409, 'album.deleteLocked')
    await client.query('DELETE FROM albums WHERE id = $1', [albumId])
  })
}

export async function publishAlbum(pool: ConnectionPool, studioId: string, userId: string, albumId: string, metadata: AnalyticsMetadataOptions = {}): Promise<AlbumAnalyticsMetadata & { customerToken: string; photoCount: number }> {
  return withDatabaseContext(pool, { studioId, userId, scope: 'member' }, async client => {
    await requireAlbumPermission(client, studioId, userId, 'album.publish')
    const album = await client.query<{ id: string; photo_count: number; duration_days: number }>(
      "SELECT a.id, s.duration_days, count(p.id)::integer AS photo_count FROM albums a JOIN album_settings s ON s.album_id = a.id LEFT JOIN photos p ON p.album_id = a.id WHERE a.id = $1 AND a.studio_id = $2 AND a.status = 'DRAFT' GROUP BY a.id, s.duration_days", [albumId, studioId])
    if (!album.rows[0]?.photo_count) throw new StudioOperationError('Album chưa có ảnh hoặc đã xuất bản', 409, 'album.publishBlocked')
    const token = issueAccessToken()
    await client.query("UPDATE albums SET status = 'PUBLISHED', published_at = now(), expires_at = now() + ($1::integer * interval '1 day'), updated_at = now() WHERE id = $2", [album.rows[0].duration_days, albumId])
    await client.query('INSERT INTO album_tokens (id, album_id, scope, token_hash) VALUES ($1, $2, $3, $4)', [randomUUID(), albumId, 'customer', token.tokenHash])
    await recordStudioMetric(client, studioId, albumId, 'album_published')
    return { ...albumAnalyticsMetadata(albumId, metadata), customerToken: token.token, photoCount: album.rows[0].photo_count }
  })
}

export async function createAlbumShareLink(pool: ConnectionPool, studioId: string, userId: string, albumId: string): Promise<{ customerToken: string }> {
  return withDatabaseContext(pool, { studioId, userId, scope: 'member' }, async client => {
    await requireAlbumPermission(client, studioId, userId, 'album.publish')
    const album = await client.query<{ status: AlbumSummary['status']; active: boolean }>(
      'SELECT status, expires_at > now() AS active FROM albums WHERE id = $1 AND studio_id = $2 FOR UPDATE', [albumId, studioId])
    if (!album.rows[0]) throw new StudioOperationError('Album không tồn tại', 404, 'album.notFound')
    if (!album.rows[0].active || !['PUBLISHED', 'FINALIZED', 'DELIVERED'].includes(album.rows[0].status)) {
      throw new StudioOperationError('Album chưa xuất bản hoặc đã hết hạn', 409, 'album.notPublished')
    }
    const token = issueAccessToken()
    await client.query('INSERT INTO album_tokens (id, album_id, scope, token_hash) VALUES ($1, $2, $3, $4)',
      [randomUUID(), albumId, 'customer', token.tokenHash])
    return { customerToken: token.token }
  })
}
