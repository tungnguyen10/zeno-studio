import { getAppPool } from '../../db/pool'
import { ensureStudio } from '../../studios/studio'
import { requireStudioUser } from '../../utils/require-studio-user'
import { studioApi } from '../../utils/studio-api'

export default defineEventHandler(async event => {
  const user = await requireStudioUser(event)
  return studioApi(async () => ({ studio: await ensureStudio(getAppPool(), user.id, user.name || 'Studio của tôi') }))
})
