import { requirePlatformAdmin } from '../../analytics/platform-admin'
import { Ga4UpstreamError } from '../../analytics/ga4-report'
import { getCachedSiteReport, parseSiteReportDays } from '../../analytics/site-report'
import { apiError } from '../../utils/api-error'

export default defineEventHandler(async event => {
  await requirePlatformAdmin(event)
  let days: 7 | 30 | 90
  try { days = parseSiteReportDays(getQuery(event).days) }
  catch { throw apiError(400, 'request.invalid', 'Khoảng ngày không hợp lệ') }
  const config = useRuntimeConfig(event)
  if (!config.ga4PropertyId || !config.ga4PropertyTimezone || !config.ga4ServiceAccountJson) {
    throw apiError(503, 'analytics.unavailable', 'Báo cáo GA4 chưa được cấu hình')
  }
  setHeader(event, 'cache-control', 'private, no-store')
  try {
    return { report: await getCachedSiteReport({
      propertyId: config.ga4PropertyId,
      propertyTimezone: config.ga4PropertyTimezone,
      serviceAccountJson: config.ga4ServiceAccountJson,
    }, days) }
  } catch (error) {
    if (error instanceof Ga4UpstreamError && error.status === 429) {
      throw apiError(503, 'analytics.busy', 'GA4 đang giới hạn truy vấn, vui lòng thử lại')
    }
    throw apiError(502, 'analytics.unavailable', 'Không tải được báo cáo GA4')
  }
})
