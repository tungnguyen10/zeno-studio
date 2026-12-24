import type { Locale } from '../shared/i18n/locale'

// One entry per group. The imports stay dynamic so only the active language is downloaded.
const groups = {
  common: (locale: Locale) => import(`./locales/${locale}/common.json`),
  errors: (locale: Locale) => import(`./locales/${locale}/errors.json`),
}

export async function loadMessages(locale: Locale): Promise<Record<string, unknown>> {
  return Object.fromEntries(await Promise.all(
    Object.entries(groups).map(async ([name, load]) => [name, (await load(locale)).default]),
  ))
}
