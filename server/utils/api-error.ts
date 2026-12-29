import { createError, type H3Error } from 'h3'
import type { ErrorCode } from '../../shared/domain/error-codes'

/** Every expected API failure goes through here so the response always carries a code. */
export function apiError(statusCode: number, code: ErrorCode, statusMessage: string, selectedCount?: number): H3Error {
  return createError({ statusCode, statusMessage, data: { code, ...(selectedCount !== undefined && { selectedCount }) } })
}
