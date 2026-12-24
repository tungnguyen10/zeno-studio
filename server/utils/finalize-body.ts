import type { H3Event } from 'h3'
import type { FinalizeAdjustments } from '../albums/selection'
import { apiError } from './api-error'

export async function readFinalizeBody(event: H3Event): Promise<FinalizeAdjustments> {
  const body = await readBody<{ include?: unknown; exclude?: unknown; expectedCount?: unknown } | null>(event)
  const valid = (value: unknown) => value === undefined || (Array.isArray(value) && value.every(id => typeof id === 'string'))
  if (body !== null && body !== undefined && (typeof body !== 'object' || !valid(body.include) || !valid(body.exclude))) {
    throw apiError(400, 'request.invalid', 'Danh sách ảnh không hợp lệ')
  }
  const expectedCount = body?.expectedCount
  if (expectedCount !== undefined && !(Number.isInteger(expectedCount) && (expectedCount as number) >= 0)) {
    throw apiError(400, 'request.invalid', 'Số ảnh xác nhận không hợp lệ')
  }
  return { include: body?.include as string[] | undefined, exclude: body?.exclude as string[] | undefined, expectedCount: expectedCount as number | undefined }
}
