import type { H3Event } from 'h3'
import { getStudioAuth } from './auth'
import { apiError } from './api-error'

export async function requireStudioUser(event: H3Event) {
  const session = await getStudioAuth().api.getSession({ headers: event.headers })
  if (!session?.user) throw apiError(401, 'auth.required', 'Cần đăng nhập')
  if (!session.user.emailVerified) throw apiError(403, 'auth.emailUnverified', 'Cần xác minh email')
  return session.user
}
