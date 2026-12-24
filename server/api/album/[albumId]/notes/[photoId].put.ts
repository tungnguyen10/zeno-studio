import { getAppPool } from '../../../../db/pool'
import { savePhotoNote } from '../../../../albums/selection'
import { requireAlbumAccess } from '../../../../utils/album-api'
import { studioApi } from '../../../../utils/studio-api'
import { apiError } from '../../../../utils/api-error'

export default defineEventHandler(async event => {
  const access = await requireAlbumAccess(event)
  const photoId = getRouterParam(event, 'photoId')
  if (!photoId || !/^[0-9a-f-]{36}$/i.test(photoId)) throw apiError(400, 'request.invalid', 'Photo ID không hợp lệ')
  const body = await readBody<{ text?: string; expectedVersion?: number; expectedCycle?: number }>(event)
  if (typeof body?.text !== 'string' || !Number.isInteger(body.expectedVersion)) throw apiError(400, 'note.invalid', 'Ghi chú hoặc phiên bản không hợp lệ')
  // Pages opened before this field existed omit it.
  if (body.expectedCycle !== undefined && (!Number.isInteger(body.expectedCycle) || body.expectedCycle < 1)) throw apiError(400, 'request.invalid', 'Vòng chọn không hợp lệ')
  setHeader(event, 'cache-control', 'no-store')
  return studioApi(() => savePhotoNote(getAppPool(), access, photoId, body.text!, body.expectedVersion!, body.expectedCycle))
})
