import { getAppPool } from '../../../../../db/pool'
import { publishAlbum } from '../../../../../albums/album'
import { requireVerifiedDriveSource } from '../../../../../utils/drive-gate'
import { requireStudioUser } from '../../../../../utils/require-studio-user'
import { studioApi, studioIdParam } from '../../../../../utils/studio-api'
import { apiError } from '../../../../../utils/api-error'

export default defineEventHandler(async event => {
  const user = await requireStudioUser(event)
  const studioId = studioIdParam(event)
  requireVerifiedDriveSource()
  const albumId = getRouterParam(event, 'albumId')
  if (!albumId || !/^[0-9a-f-]{36}$/i.test(albumId)) throw apiError(400, 'request.invalid', 'Album ID không hợp lệ')
  setHeader(event, 'cache-control', 'no-store')
  return studioApi(() => publishAlbum(getAppPool(), studioId, user.id, albumId, { analyticsIdSecret: useRuntimeConfig(event).analyticsIdSecret }))
})
