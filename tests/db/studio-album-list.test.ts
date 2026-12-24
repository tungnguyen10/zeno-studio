import { afterAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFile } from 'node:fs/promises'
import { createAlbum, getStudioAlbums, publishAlbum } from '../../server/albums/album'
import { ensureStudio } from '../../server/studios/studio'
import type { PhotoSourceAdapter } from '../../server/photo-sources/photo-source'
import type { SelectionLimit } from '../../shared/domain/selection'

const db = await PGlite.create()
for (const name of ['000_auth.sql', '001_core.sql', '002_workflow.sql', '003_rls.sql', '004_expiry.sql', '005_album_owner_guard.sql', '006_auth_column_names.sql', '007_studio_membership_context.sql', '008_studio_invitations.sql', '009_studio_bootstrap_guard.sql', '010_album_source_details.sql', '011_album_token_access.sql', '012_selection_cycles.sql', '013_participant_rls.sql', '016_photo_thumbnails.sql', '017_guest_albums.sql', '019_shared_customer_participant.sql', '020_album_archive.sql', '021_album_download.sql', '022_album_download_public_settings.sql', '025_studio_analytics.sql']) {
  await db.exec(await readFile(new URL(`../../db/migrations/${name}`, import.meta.url), 'utf8'))
}
await db.exec('SET ROLE app_runtime')
let queries = 0
const pool = { async connect() { return { query: (sql: string, values?: unknown[]) => { queries++; return db.query(sql, values) }, release() {} } } }
afterAll(async () => { await db.close() })

/** Seeds rows past row-level security. */
async function asOwner<T>(work: () => Promise<T>): Promise<T> {
  await db.exec('RESET ROLE')
  try { return await work() } finally { await db.exec('SET ROLE app_runtime') }
}

// Drive returns the files in reverse, so album order (by filename) differs from insertion order in Drive.
const source = (count: number): PhotoSourceAdapter => ({
  async listPhotos() {
    return { items: Array.from({ length: count }, (_, index) => count - 1 - index)
      .map(index => ({ id: `drive-${index}`, filename: `${String(index).padStart(3, '0')}.jpg`, mimeType: 'image/jpeg' })) }
  },
  async readPhoto() { return new Response() },
})

async function makeStudio(userId: string) {
  return (await ensureStudio(pool, userId, userId)).id
}

async function makeAlbum(studioId: string, userId: string, photoCount: number, limit: SelectionLimit = { kind: 'unlimited' }) {
  return createAlbum(pool, source(photoCount), { studioId, userId, title: 'Album', folderUrl: 'https://drive.google.com/drive/folders/folder123', expiresInDays: 15, limit })
}

async function photosOf(albumId: string) {
  return asOwner(async () => (await db.query<{ id: string; sourceFileId: string }>(
    'SELECT id, source_file_id AS "sourceFileId" FROM photos WHERE album_id = $1 ORDER BY sort_order, id', [albumId])).rows)
}

async function choose(albumId: string, photoIds: string[]) {
  await asOwner(async () => {
    for (const photoId of photoIds) {
      await db.query(
        `INSERT INTO selections (album_id, list_id, photo_id)
         SELECT $1, l.id, $2 FROM selection_lists l WHERE l.album_id = $1 AND l.kind = 'shared'`, [albumId, photoId])
    }
  })
}

async function note(albumId: string, photoId: string, body: string) {
  await asOwner(async () => {
    const participant = await db.query<{ id: string }>(
      "INSERT INTO participants (album_id, display_name, role) VALUES ($1, 'Khách', 'participant') RETURNING id", [albumId])
    await db.query('INSERT INTO photo_notes (album_id, photo_id, participant_id, body) VALUES ($1, $2, $3, $4)',
      [albumId, photoId, participant.rows[0]!.id, body])
  })
}

const listed = async (studioId: string, userId: string, albumId: string) =>
  (await getStudioAlbums(pool, studioId, userId)).find(album => album.id === albumId)!

describe('studio album list', () => {
  it('returns the limit rule and the first photo as the cover of a draft', async () => {
    const studioId = await makeStudio('cover-owner')
    const album = await makeAlbum(studioId, 'cover-owner', 3, { kind: 'range', min: 1, max: 2 })
    const cover = (await photosOf(album.id)).slice(0, 1)
    expect(cover[0]?.sourceFileId).toBe('drive-0')
    const expected = { limitKind: 'range', limitMin: 1, selectionLimit: 2, noteCount: 0, previewPhotos: cover }
    expect(album).toMatchObject(expected)
    expect(await listed(studioId, 'cover-owner', album.id)).toMatchObject(expected)
  })

  it.each([
    [{ kind: 'unlimited' }, null, null],
    [{ kind: 'maximum', count: 2 }, null, 2],
    [{ kind: 'minimum', count: 2 }, 2, null],
    [{ kind: 'exact', count: 2 }, 2, 2],
  ] as [SelectionLimit, number | null, number | null][])('reports the bounds of %o', async (limit, limitMin, selectionLimit) => {
    const userId = `limit-${limit.kind}`
    const studioId = await makeStudio(userId)
    const album = await makeAlbum(studioId, userId, 3, limit)
    const expected = { limitKind: limit.kind, limitMin, selectionLimit }
    expect(album).toMatchObject(expected)
    expect(await listed(studioId, userId, album.id)).toMatchObject(expected)
  })

  it('previews the first ten chosen photos of a published album and counts their notes', async () => {
    const studioId = await makeStudio('preview-owner')
    const album = await makeAlbum(studioId, 'preview-owner', 14)
    await publishAlbum(pool, studioId, 'preview-owner', album.id)
    expect(await listed(studioId, 'preview-owner', album.id)).toMatchObject({ selectedCount: 0, noteCount: 0, previewPhotos: [] })

    const photos = await photosOf(album.id)
    await choose(album.id, photos.slice(1, 13).reverse().map(photo => photo.id))
    await note(album.id, photos[2]!.id, 'Làm sáng da')
    await note(album.id, photos[12]!.id, 'Crop')
    await note(album.id, photos[3]!.id, '')
    await note(album.id, photos[13]!.id, 'Not chosen')
    // A second person writing on a noted photo does not make it two photos.
    await note(album.id, photos[2]!.id, 'Softer light')
    expect(await listed(studioId, 'preview-owner', album.id)).toMatchObject({
      selectedCount: 12, noteCount: 2, previewPhotos: photos.slice(1, 11),
    })

    // Only the choices of the current cycle count once an album has been reopened.
    await asOwner(() => db.query('UPDATE albums SET current_cycle = 2 WHERE id = $1', [album.id]))
    expect(await listed(studioId, 'preview-owner', album.id)).toMatchObject({ selectedCount: 0, noteCount: 0, previewPhotos: [] })
  })

  it('shows the cover, not the choices, once an album is finalized or overdue', async () => {
    const studioId = await makeStudio('finished-owner')
    for (const change of ["status = 'FINALIZED'", "expires_at = now() - interval '1 day'"]) {
      const album = await makeAlbum(studioId, 'finished-owner', 3)
      await publishAlbum(pool, studioId, 'finished-owner', album.id)
      const photos = await photosOf(album.id)
      await choose(album.id, [photos[2]!.id])
      await note(album.id, photos[2]!.id, 'Keep')
      await asOwner(() => db.query(`UPDATE albums SET ${change} WHERE id = $1`, [album.id]))
      expect(await listed(studioId, 'finished-owner', album.id), change).toMatchObject({
        selectedCount: 1, noteCount: 1, previewPhotos: photos.slice(0, 1),
      })
    }
  })

  it('never shows one studio the previews of another', async () => {
    const studioId = await makeStudio('private-owner')
    const otherId = await makeStudio('nosy-owner')
    const album = await makeAlbum(studioId, 'private-owner', 2)
    await publishAlbum(pool, studioId, 'private-owner', album.id)
    await choose(album.id, [(await photosOf(album.id))[0]!.id])
    await expect(getStudioAlbums(pool, studioId, 'nosy-owner')).rejects.toMatchObject({ statusCode: 403 })
    expect(await getStudioAlbums(pool, otherId, 'nosy-owner')).toEqual([])
  })

  it('gives a retoucher the same previews, since the policies let every member read selections', async () => {
    const studioId = await makeStudio('team-owner')
    const album = await makeAlbum(studioId, 'team-owner', 2)
    await publishAlbum(pool, studioId, 'team-owner', album.id)
    await choose(album.id, [(await photosOf(album.id))[1]!.id])
    await asOwner(() => db.query("INSERT INTO studio_members (studio_id, user_id, role) VALUES ($1, 'team-retoucher', 'retoucher')", [studioId]))
    expect(await listed(studioId, 'team-retoucher', album.id)).toEqual(await listed(studioId, 'team-owner', album.id))
  })

  it('returns no previews and no notes when row-level security hides the selections', async () => {
    const studioId = await makeStudio('hidden-owner')
    const album = await makeAlbum(studioId, 'hidden-owner', 2)
    await publishAlbum(pool, studioId, 'hidden-owner', album.id)
    const photo = (await photosOf(album.id))[0]!
    await choose(album.id, [photo.id])
    await note(album.id, photo.id, 'Hidden')
    // No studio role is blocked today, so the test adds the block itself.
    await asOwner(() => db.exec('CREATE POLICY test_hide_selections ON selections AS RESTRICTIVE FOR SELECT TO app_runtime USING (false)'))
    try {
      expect(await listed(studioId, 'hidden-owner', album.id)).toMatchObject({ selectedCount: 0, noteCount: 0, previewPhotos: [] })
    } finally {
      await asOwner(() => db.exec('DROP POLICY test_hide_selections ON selections'))
    }
  })

  it('lists 200 albums with as many queries as one', async () => {
    const studioId = await makeStudio('busy-owner')
    const first = await makeAlbum(studioId, 'busy-owner', 2)
    await publishAlbum(pool, studioId, 'busy-owner', first.id)
    queries = 0
    await getStudioAlbums(pool, studioId, 'busy-owner')
    const forOne = queries

    await asOwner(() => db.exec(`
      WITH added AS (
        INSERT INTO albums (studio_id, title, status, expires_at)
        SELECT '${studioId}', 'Bulk ' || n, CASE WHEN n % 2 = 0 THEN 'PUBLISHED' ELSE 'DRAFT' END, now() + interval '10 days'
        FROM generate_series(1, 199) n RETURNING id
      ), sources AS (
        INSERT INTO photo_sources (album_id, kind, folder_id) SELECT id, 'google_drive', 'folder' FROM added RETURNING id, album_id
      )
      INSERT INTO photos (album_id, source_id, source_file_id, filename, mime_type)
      SELECT album_id, id, 'bulk', 'bulk.jpg', 'image/jpeg' FROM sources`))
    queries = 0
    const albums = await getStudioAlbums(pool, studioId, 'busy-owner')
    expect(albums).toHaveLength(200)
    expect(albums.filter(album => album.previewPhotos.length === 1)).toHaveLength(100)
    expect(queries).toBe(forOne)
  })
})
