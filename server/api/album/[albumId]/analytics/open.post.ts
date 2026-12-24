import { getAppPool } from '../../../../db/pool'
import { withDatabaseContext } from '../../../../db/context'
import { requireAlbumAccess } from '../../../../utils/album-api'
import { apiError } from '../../../../utils/api-error'

export default defineEventHandler(async event => {
  setHeader(event, 'cache-control', 'no-store')
  const access = await requireAlbumAccess(event)
  if (!['customer', 'participant', 'finalizer'].includes(access.scope)) {
    throw apiError(403, 'permission.denied', 'Không có quyền mở gallery')
  }
  const config = useRuntimeConfig(event).public
  if (String(config.studioGalleryAnalyticsEnabled) !== 'true') {
    throw apiError(404, 'analytics.disabled', 'Thống kê lượt mở chưa được bật')
  }
  try {
    await withDatabaseContext(getAppPool(), {
      albumId: access.albumId, participantId: access.participantId ?? undefined, scope: access.scope,
    }, client => client.query('SELECT app_private.record_gallery_open($1)', [access.albumId]))
  } catch (cause) {
    if ((cause as { code?: string }).code === '22023') throw apiError(429, 'analytics.busy', 'Quá nhiều lượt mở album')
    throw cause
  }
  setResponseStatus(event, 204)
  return null
})
