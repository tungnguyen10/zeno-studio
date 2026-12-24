import { useI18n } from 'vue-i18n'
import { authErrorKey, errorCodeOf, type ActionKey } from '~/lib/error-code'

/**
 * Sentences for failures, in the language on screen. Keep the failure and call these from the
 * template or a `computed`, so a message already shown follows a language change.
 */
export function useErrorText() {
  const { t } = useI18n()
  const actionText = (action: ActionKey) => t(`errors.action.${action}`)

  function errorText(cause: unknown, action: ActionKey): string {
    const code = errorCodeOf(cause)
    return code ? t(`errors.code.${code}`) : actionText(action)
  }

  function authErrorText(error: { code?: string; status?: number }, action: ActionKey): string {
    // The rate limiter answers without a code.
    const key = error.status === 429 ? 'errors.auth.tooManyAttempts' : authErrorKey(error.code)
    return key ? t(key) : actionText(action)
  }

  return { errorText, authErrorText }
}
