import { formatDate, formatNumber } from '~~/shared/i18n/format'

/** Each call reads the current locale, so a template or computed updates when the language changes. */
export function useLocaleFormat() {
  const { locale } = useAppLocale()
  return {
    number: (value: number) => formatNumber(locale.value, value),
    date: (value: string | Date, options?: Intl.DateTimeFormatOptions) => formatDate(locale.value, value, options),
  }
}
