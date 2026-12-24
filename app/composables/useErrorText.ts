import { useI18n } from 'vue-i18n'
import { AuthError, KeyedError, LocalError, authErrorKey, errorCodeOf, type ActionKey, type Failure } from '~/lib/error-code'

/**
 * Sentences for failures, in the language on screen. Keep the failure and call these from the
 * template or a `computed`, so a message already shown follows a language change.
 */
export function useErrorText() {
  const { t } = useI18n()
  const actionText = (action: ActionKey) => t(`errors.action.${action}`)

  function errorText(cause: unknown, action: ActionKey): string {
    if (cause instanceof LocalError) return cause.text
    if (cause instanceof KeyedError) return t(cause.key)
    if (cause instanceof AuthError) return authErrorText(cause.error, action)
    const code = errorCodeOf(cause)
    return code ? t(`errors.code.${code}`) : actionText(action)
  }

  function authErrorText(error: { code?: string; status?: number }, action: ActionKey): string {
    // The rate limiter answers without a code.
    const key = error.status === 429 ? 'errors.auth.tooManyAttempts' : authErrorKey(error.code)
    return key ? t(key) : actionText(action)
  }

  /** For a kept failure; empty when there is none. */
  const failureText = (failure: Failure | null | undefined) => failure ? errorText(failure.cause, failure.action) : ''

  return { errorText, authErrorText, failureText }
}
