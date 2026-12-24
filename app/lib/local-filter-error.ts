import { LocalFilterError } from '~~/shared/domain/destination-path'

/** A sentence kept as its dictionary key, so it follows the language. `reason` fills `{reason}`. */
export interface FilterText {
  key: string
  params?: Record<string, string | number>
  reason?: FilterText
}

const BROWSER_FAILURES: Record<string, string> = {
  NotAllowedError: 'notAllowed',
  NotFoundError: 'notFound',
  NoModificationAllowedError: 'locked',
  QuotaExceededError: 'diskFull',
  NotReadableError: 'notReadable',
}

/** The browser's own words are never shown: a failure we do not recognise reads as `fallback`. */
export function localFilterError(cause: unknown, fallback: string): FilterText {
  if (cause instanceof LocalFilterError) return { key: `filter.code.${cause.code}` }
  if (cause instanceof DOMException && Object.hasOwn(BROWSER_FAILURES, cause.name)) return { key: `filter.code.browser.${BROWSER_FAILURES[cause.name]}` }
  return { key: fallback }
}

type Translate = (key: string, params: Record<string, unknown>) => string

export function translateFilterText(t: Translate, text: FilterText): string {
  return t(text.key, { ...text.params, ...(text.reason ? { reason: translateFilterText(t, text.reason) } : {}) })
}
