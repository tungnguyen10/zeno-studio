import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFile } from 'node:fs/promises'
import { createAlbum, publishAlbum } from '../../server/albums/album'
import { finalizeStudioSelection, setPhotoSelection } from '../../server/albums/selection'
import { joinAlbum, listAlbumPhotos, resolveAlbumAccess } from '../../server/albums/access'
import { ensureStudio } from '../../server/studios/studio'
import type { PhotoSourceAdapter } from '../../server/photo-sources/photo-source'

const holder = vi.hoisted(() => ({ pool: null as unknown }))
vi.mock('../../server/db/pool', () => ({ getAppPool: () => holder.pool }))

const db = await PGlite.create()
for (const name of ['000_auth.sql', '001_core.sql', '002_workflow.sql', '003_rls.sql', '004_expiry.sql', '005_album_owner_guard.sql', '006_auth_column_names.sql', '007_studio_membership_context.sql', '008_studio_invitations.sql', '009_studio_bootstrap_guard.sql', '010_album_source_details.sql', '011_album_token_access.sql', '012_selection_cycles.sql', '013_participant_rls.sql', '016_photo_thumbnails.sql', '017_guest_albums.sql', '019_shared_customer_participant.sql', '020_album_archive.sql', '021_album_download.sql', '025_studio_analytics.sql']) {
  await db.exec(await readFile(new URL(`../../db/migrations/${name}`, import.meta.url), 'utf8'))
}
await db.exec('SET ROLE app_runtime')
const pool = { async connect() { return { query: (sql: string, values?: unknown[]) => db.query(sql, values), release() {} } } }
holder.pool = pool
afterAll(async () => { await db.close() })
const source: PhotoSourceAdapter = {
  async listPhotos() { return { items: [{ id: 'photo-a', filename: 'A.JPG', mimeType: 'image/jpeg' }, { id: 'photo-b', filename: 'B.JPG', mimeType: 'image/jpeg' }] } },
  async readPhoto() { return new Response() },
}

type Event = { albumId: string; authorization: string; filter: string }
type Handler = (event: Event) => Promise<{ items: { filename: string }[]; selectedCount: number }>
let photos: Handler

async function customerAlbum(owner: string) {
  const studio = await ensureStudio(pool, owner, owner)
  const album = await createAlbum(pool, source, { studioId: studio.id, userId: owner, title: owner, folderUrl: `https://drive.google.com/drive/folders/${owner}`, expiresInDays: 15, limit: { kind: 'unlimited' } })
  const { customerToken } = await publishAlbum(pool, studio.id, owner, album.id)
  const token = (await joinAlbum(pool, (await resolveAlbumAccess(pool, customerToken))!)).token
  const access = (await resolveAlbumAccess(pool, token))!
  const first = (await listAlbumPhotos(pool, access)).items[0]!
  await setPhotoSelection(pool, access, first.id, true, 0)
  return { studioId: studio.id, owner, albumId: album.id, authorization: `Bearer ${token}` }
}

beforeAll(async () => {
  vi.stubGlobal('defineEventHandler', (fn: Handler) => fn)
  vi.stubGlobal('getRouterParam', (event: Event) => event.albumId)
  vi.stubGlobal('getHeader', (event: Event) => event.authorization)
  vi.stubGlobal('getCookie', () => undefined)
  vi.stubGlobal('getQuery', (event: Event) => ({ filter: event.filter }))
  vi.stubGlobal('setHeader', () => {})
  vi.stubGlobal('createError', (input: { statusCode: number; data: unknown }) => Object.assign(new Error('request failed'), input))
  photos = (await import('../../server/api/album/[albumId]/photos.get')).default as unknown as Handler
})

describe('the final set on the customer route', () => {
  it('is served only for the customer’s own album, and only once it is finalized', async () => {
    const mine = await customerAlbum('final-mine')
    const other = await customerAlbum('final-other')
    const read = (albumId: string, authorization: string) => photos({ albumId, authorization, filter: 'final' })

    await expect(read(mine.albumId, mine.authorization)).rejects.toMatchObject({ statusCode: 409, data: { code: 'selection.notFinalized' } })
    await finalizeStudioSelection(pool, mine.studioId, mine.owner, mine.albumId)
    expect(await read(mine.albumId, mine.authorization)).toMatchObject({ selectedCount: 1, items: [{ filename: 'A.JPG' }] })
    await expect(read(mine.albumId, other.authorization)).rejects.toMatchObject({ statusCode: 403, data: { code: 'link.invalid' } })
    await expect(read(other.albumId, mine.authorization)).rejects.toMatchObject({ statusCode: 403, data: { code: 'link.invalid' } })
  })
})
