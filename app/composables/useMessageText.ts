import { useI18n } from 'vue-i18n'
import type { Failure } from '~/lib/error-code'

/** What a message kept in state holds: never a finished sentence, so it follows a language change. */
export interface Message { key: string; params?: Record<string, string | number> }

export function useMessageText() {
  const { t } = useI18n()
  const format = useLocaleFormat()
  const { failureText } = useErrorText()

  /** Numbers are written the reader's way; `count` also picks the plural form. */
  function say(key: string, params: NonNullable<Message['params']> = {}): string {
    const named = Object.fromEntries(Object.entries(params).map(([name, value]) => [name, typeof value === 'number' ? format.number(value) : value]))
    return typeof params.count === 'number' ? t(key, named, params.count) : t(key, named)
  }

  const messageText = (message: Message | Failure | null) =>
    !message ? '' : 'key' in message ? say(message.key, message.params) : failureText(message)

  return { say, messageText }
}
