import { getAppPool } from '../../../db/pool'
import { getAlbumOverview } from '../../../albums/access'
import { requireAlbumAccess } from '../../../utils/album-api'
import { studioApi } from '../../../utils/studio-api'

export default defineEventHandler(async event => {
  const access = await requireAlbumAccess(event)
  setHeader(event, 'cache-control', 'no-store')
  return studioApi(async () => ({ album: await getAlbumOverview(getAppPool(), access, { analyticsIdSecret: useRuntimeConfig(event).analyticsIdSecret }) }))
})
