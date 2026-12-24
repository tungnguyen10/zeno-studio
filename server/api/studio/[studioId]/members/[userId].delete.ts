import { getAppPool } from '../../../../db/pool'
import { revokeStudioMember } from '../../../../studios/members'
import { requireStudioUser } from '../../../../utils/require-studio-user'
import { studioApi, studioIdParam } from '../../../../utils/studio-api'
import { apiError } from '../../../../utils/api-error'

export default defineEventHandler(async event => {
  const user = await requireStudioUser(event)
  const studioId = studioIdParam(event)
  const memberUserId = getRouterParam(event, 'userId')
  if (!memberUserId) throw apiError(400, 'request.invalid', 'Thiếu thành viên')
  await studioApi(() => revokeStudioMember(getAppPool(), studioId, user.id, memberUserId))
  return { ok: true }
})
