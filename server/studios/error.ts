import type { ErrorCode } from '../../shared/domain/error-codes'

export class StudioOperationError extends Error {
  constructor(message: string, readonly statusCode: 400 | 403 | 404 | 409 | 410 | 413 | 422 | 429 | 502 | 503, readonly code: ErrorCode, readonly selectedCount?: number) {
    super(message)
  }
}
