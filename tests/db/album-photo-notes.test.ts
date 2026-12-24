import { afterAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFile } from 'node:fs/promises'
import { createAlbum, publishAlbum } from '../../server/albums/album'
import { joinAlbum, listAlbumPhotos, resolveAlbumAccess, type AlbumAccess } from '../../server/albums/access'
import { getStudioAlbumWorkspace, listManagedAlbumPhotos } from '../../server/albums/workspace'
import { finalizeStudioSelection, reopenStudioSelection, savePhotoNote, setPhotoSelection } from '../../server/albums/selection'
import { ensureStudio } from '../../server/studios/studio'
import type { PhotoSourceAdapter } from '../../server/photo-sources/photo-source'

const db = await PGlite.create()
for (const name of ['000_auth.sql', '001_core.sql', '002_workflow.sql', '003_rls.sql', '004_expiry.sql', '005_album_owner_guard.sql', '006_auth_column_names.sql', '007_studio_membership_context.sql', '008_studio_invitations.sql', '009_studio_bootstrap_guard.sql', '010_album_source_details.sql', '011_album_token_access.sql', '012_selection_cycles.sql', '013_participant_rls.sql', '016_photo_thumbnails.sql', '017_guest_albums.sql', '019_shared_customer_participant.sql', '020_album_archive.sql', '021_album_download.sql', '022_album_download_public_settings.sql', '025_studio_analytics.sql']) {
  await db.exec(await readFile(new URL(`../../db/migrations/${name}`, import.meta.url), 'utf8'))
}
await db.exec('SET ROLE app_runtime')
const pool = { async connect() { return { query: (sql: string, values?: unknown[]) => db.query(sql, values), release() {} } } }
afterAll(async () => { await db.close() })

const source: PhotoSourceAdapter = {
  async listPhotos() { return { items: Array.from({ length: 6 }, (_, index) => ({ id: `drive-${index}`, filename: `${index}.jpg`, mimeType: 'image/jpeg' })) } },
  async readPhoto() { return new Response() },
}

/** A published album whose customer chose photos 0-3 and wrote on 0, 2 and 3; 3 was then emptied. */
async function seed(userId: string) {
  const studio = await ensureStudio(pool, userId, userId)
  const album = await createAlbum(pool, source, { studioId: studio.id, userId, title: 'Album', folderUrl: 'https://drive.google.com/drive/folders/folder123', expiresInDays: 15, limit: { kind: 'unlimited' } })
  const { customerToken } = await publishAlbum(pool, studio.id, userId, album.id)
  const link = (await resolveAlbumAccess(pool, customerToken))!
  const customer: AlbumAccess = (await resolveAlbumAccess(pool, (await joinAlbum(pool, link)).token))!
  const photos = (await listManagedAlbumPhotos(pool, { kind: 'member', studioId: studio.id, userId }, album.id, { limit: 10, filter: 'all' })).items
  let version = 0
  for (const photo of photos.slice(0, 5)) version = (await setPhotoSelection(pool, customer, photo.id, true, version)).version
  await savePhotoNote(pool, customer, photos[0]!.id, 'Brighten the faces', 0)
  await savePhotoNote(pool, customer, photos[2]!.id, 'Crop closer', 0)
  await savePhotoNote(pool, customer, photos[3]!.id, 'Draft', 0)
  await savePhotoNote(pool, customer, photos[3]!.id, '', 1)
  await savePhotoNote(pool, customer, photos[4]!.id, 'Removed afterwards', 0)
  version = (await setPhotoSelection(pool, customer, photos[4]!.id, false, version)).version
  const manager = { kind: 'member' as const, studioId: studio.id, userId }
  return { studio, album, customer, manager, photos, version }
}

describe('retouching notes on the managed album', () => {
  it('pages only the chosen photos that have a note', async () => {
    const { studio, album, manager, photos } = await seed('notes-owner')
    const first = await listManagedAlbumPhotos(pool, manager, album.id, { limit: 1, filter: 'noted' })
    expect(first.items.map(item => [item.id, item.note])).toEqual([[photos[0]!.id, 'Brighten the faces']])
    expect(first).toMatchObject({ total: 6, selectedCount: 4 })
    const second = await listManagedAlbumPhotos(pool, manager, album.id, { limit: 1, cursor: first.nextCursor!, filter: 'noted' })
    expect(second.items.map(item => [item.id, item.note])).toEqual([[photos[2]!.id, 'Crop closer']])
    expect(second.nextCursor).toBeNull()
    expect((await getStudioAlbumWorkspace(pool, studio.id, 'notes-owner', album.id)).noteCount).toBe(2)
  })

  it('carries a note only for a chosen photo that has one', async () => {
    const { album, manager } = await seed('note-items-owner')
    const all = await listManagedAlbumPhotos(pool, manager, album.id, { limit: 10, filter: 'all' })
    expect(all.items.map(item => item.note)).toEqual(['Brighten the faces', null, 'Crop closer', null, null, null])
  })

  it('keeps notes through a reopen and drops one when its photo is taken out', async () => {
    const { studio, album, customer, manager, photos, version } = await seed('note-cycle-owner')
    await finalizeStudioSelection(pool, studio.id, 'note-cycle-owner', album.id)
    await reopenStudioSelection(pool, studio.id, 'note-cycle-owner', album.id)
    const noted = async () => (await listManagedAlbumPhotos(pool, manager, album.id, { limit: 10, filter: 'noted' })).items.map(item => item.note)
    expect(await noted()).toEqual(['Brighten the faces', 'Crop closer'])

    // The reopened list carries the version on.
    expect(await setPhotoSelection(pool, customer, photos[0]!.id, false, version + 1)).toMatchObject({ changed: true })
    expect(await noted()).toEqual(['Crop closer'])
    expect((await getStudioAlbumWorkspace(pool, studio.id, 'note-cycle-owner', album.id)).noteCount).toBe(1)
  })

  it('stays inside the studio', async () => {
    const { album } = await seed('note-home-owner')
    const other = await ensureStudio(pool, 'note-other-owner', 'Other')
    await expect(listManagedAlbumPhotos(pool, { kind: 'member', studioId: other.id, userId: 'note-other-owner' }, album.id, { limit: 10, filter: 'noted' }))
      .rejects.toMatchObject({ statusCode: 404 })
  })

  it('never reaches the customer page', async () => {
    const { customer } = await seed('note-private-owner')
    for (const filter of ['all', 'selected'] as const) {
      const page = await listAlbumPhotos(pool, customer, 10, undefined, filter)
      expect(page.items.length).toBeGreaterThan(0)
      expect(page.items.some(item => 'note' in item)).toBe(false)
      expect(page).not.toHaveProperty('noteCount')
    }
    await expect(listAlbumPhotos(pool, customer, 10, undefined, 'noted')).rejects.toMatchObject({ statusCode: 400 })
  })
})
