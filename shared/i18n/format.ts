import { LOCALE_TAGS, type Locale } from './locale'

// Building a formatter is far dearer than using one, and lists format many values alike.
function cached<F>(create: (tag: string, options?: object) => F): (locale: Locale, options?: object) => F {
  const made = new Map<string, F>()
  return (locale, options) => {
    const key = `${locale} ${JSON.stringify(options)}`
    let formatter = made.get(key)
    if (!formatter) made.set(key, formatter = create(LOCALE_TAGS[locale], options))
    return formatter
  }
}

const numbers = cached((tag, options) => new Intl.NumberFormat(tag, options))
const dates = cached((tag, options) => new Intl.DateTimeFormat(tag, options))

export function formatNumber(locale: Locale, value: number, options?: Intl.NumberFormatOptions): string {
  return numbers(locale, options).format(value)
}

export function formatDate(locale: Locale, value: string | Date, options?: Intl.DateTimeFormatOptions): string {
  return dates(locale, options).format(new Date(value))
}

export function compareText(locale: Locale, a: string, b: string): number {
  return a.localeCompare(b, LOCALE_TAGS[locale])
}
