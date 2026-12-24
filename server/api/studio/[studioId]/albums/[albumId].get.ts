import { getAppPool } from '../../../../db/pool'
import { getStudioAlbumWorkspace } from '../../../../albums/workspace'
import { requireStudioUser } from '../../../../utils/require-studio-user'
import { studioApi, studioIdParam } from '../../../../utils/studio-api'
import { apiError } from '../../../../utils/api-error'

export default defineEventHandler(async event => {
  const user = await requireStudioUser(event)
  const studioId = studioIdParam(event)
  const albumId = getRouterParam(event, 'albumId')
  if (!albumId || !/^[0-9a-f-]{36}$/i.test(albumId)) throw apiError(400, 'request.invalid', 'Album ID không hợp lệ')
  setHeader(event, 'cache-control', 'no-store')
  return studioApi(() => getStudioAlbumWorkspace(getAppPool(), studioId, user.id, albumId, { analyticsIdSecret: useRuntimeConfig(event).analyticsIdSecret }))
})
