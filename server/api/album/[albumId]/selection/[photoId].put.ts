import { getAppPool } from '../../../../db/pool'
import { setPhotoSelection } from '../../../../albums/selection'
import { requireAlbumAccess } from '../../../../utils/album-api'
import { studioApi } from '../../../../utils/studio-api'
import { apiError } from '../../../../utils/api-error'

export default defineEventHandler(async event => {
  const access = await requireAlbumAccess(event)
  const photoId = getRouterParam(event, 'photoId')
  if (!photoId || !/^[0-9a-f-]{36}$/i.test(photoId)) throw apiError(400, 'request.invalid', 'Photo ID không hợp lệ')
  const body = await readBody<{ selected?: boolean; expectedVersion?: number }>(event)
  if (typeof body?.selected !== 'boolean' || !Number.isInteger(body.expectedVersion)) throw apiError(400, 'request.invalid', 'Lựa chọn hoặc phiên bản không hợp lệ')
  setHeader(event, 'cache-control', 'no-store')
  return studioApi(() => setPhotoSelection(getAppPool(), access, photoId, body.selected!, body.expectedVersion!))
})
