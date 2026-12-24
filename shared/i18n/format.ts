import { LOCALE_TAGS, type Locale } from './locale'

export function formatNumber(locale: Locale, value: number, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(LOCALE_TAGS[locale], options).format(value)
}

export function formatDate(locale: Locale, value: string | Date, options?: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(LOCALE_TAGS[locale], options).format(new Date(value))
}

export function compareText(locale: Locale, a: string, b: string): number {
  return a.localeCompare(b, LOCALE_TAGS[locale])
}
