import { isErrorCode, type ErrorCode } from '~~/shared/domain/error-codes'

/** What the user was doing, for the sentence shown when a failure has no known code. */
export const ACTION_KEYS = [
  'loadAlbum', 'loadAlbums', 'loadPhotos', 'loadResults', 'loadStudio', 'loadMembers', 'loadAnalytics',
  'createAlbum', 'publish', 'finalize', 'reopen', 'save', 'delete', 'download', 'export',
  'invite', 'member', 'auth', 'generic',
] as const

export type ActionKey = typeof ACTION_KEYS[number]

/** A known code found by client code that reads a `Response` itself. */
export class CodedError extends Error {
  constructor(readonly code: ErrorCode) {
    super(code)
    this.name = 'CodedError'
  }
}

/** Client copy that is safe to show as it is. Not translated yet: it moves with its screen. */
export class LocalError extends Error {
  constructor(readonly text: string) {
    super(text)
    this.name = 'LocalError'
  }
}

/** A client failure with its own sentence, kept as a dictionary key. */
export class KeyedError extends Error {
  constructor(readonly key: string) {
    super(key)
    this.name = 'KeyedError'
  }
}

/** A `result.error` returned by Better Auth, kept so its sentence can be chosen on screen. */
export class AuthError extends Error {
  constructor(readonly error: { code?: string; status?: number }) {
    super(error.code ?? 'AUTH_ERROR')
    this.name = 'AuthError'
  }
}

/** What is kept of a failure. The sentence is made on screen, so it follows the language. */
export interface Failure { cause: unknown; action: ActionKey }

/** The code of a failed request, from a `$fetch` or `useFetch` error, a parsed JSON body or a `CodedError`. */
export function errorCodeOf(cause: unknown): ErrorCode | null {
  try {
    if (cause instanceof CodedError) return cause.code
    const data = (cause as { data?: { code?: unknown; data?: { code?: unknown } } } | null | undefined)?.data
    // A fetch error holds the response body in `data`; a body holds the code in its own `data`.
    const code = data?.data?.code ?? data?.code
    return isErrorCode(code) ? code : null
  } catch {
    return null
  }
}

// Better Auth sends its own codes. Sign-up copy never says that an account exists.
const AUTH_ERRORS = new Map<unknown, string>([
  ['INVALID_EMAIL_OR_PASSWORD', 'invalidCredentials'],
  ['INVALID_EMAIL', 'invalidEmail'],
  ['EMAIL_NOT_VERIFIED', 'emailNotVerified'],
  ['PASSWORD_TOO_SHORT', 'passwordTooShort'],
  ['PASSWORD_TOO_LONG', 'passwordTooLong'],
  ['USER_ALREADY_EXISTS', 'signUpFailed'],
  ['USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL', 'signUpFailed'],
  ['INVALID_TOKEN', 'invalidToken'],
  ['TOKEN_EXPIRED', 'invalidToken'],
])

export function authErrorKey(code: unknown): string | null {
  const name = AUTH_ERRORS.get(code)
  return name ? `errors.auth.${name}` : null
}
