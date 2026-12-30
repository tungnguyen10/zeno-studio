import { StudioOperationError } from '../studios/error'
import { apiError } from './api-error'

export function studioIdParam(event: Parameters<typeof getRouterParam>[0]): string {
  const id = getRouterParam(event, 'studioId')
  if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    throw apiError(400, 'request.invalid', 'Studio ID không hợp lệ')
  }
  return id
}

export async function studioApi<T>(work: () => Promise<T>): Promise<T> {
  try { return await work() }
  catch (error) {
    if (error instanceof StudioOperationError) {
      throw apiError(error.statusCode, error.code, error.message, error.selectedCount)
    }
    throw error
  }
}
