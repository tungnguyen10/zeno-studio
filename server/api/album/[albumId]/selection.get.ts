import { getAppPool } from '../../../db/pool'
import { getSelectionState } from '../../../albums/selection'
import { requireAlbumAccess } from '../../../utils/album-api'
import { studioApi } from '../../../utils/studio-api'
import { apiError } from '../../../utils/api-error'

export default defineEventHandler(async event => {
  const access = await requireAlbumAccess(event)
  const since = getQuery(event).since
  const known = typeof since === 'string' && /^\d{1,9}$/.test(since) ? Number(since) : undefined
  if (since !== undefined && known === undefined) throw apiError(400, 'request.invalid', 'Phiên bản không hợp lệ')
  setHeader(event, 'cache-control', 'no-store')
  return studioApi(() => getSelectionState(getAppPool(), access, known))
})
