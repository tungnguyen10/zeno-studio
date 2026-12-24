import type { Locale } from '../shared/i18n/locale'

// One entry per group. The imports stay dynamic so only the active language is downloaded.
const groups = {
  common: (locale: Locale) => import(`./locales/${locale}/common.json`),
  errors: (locale: Locale) => import(`./locales/${locale}/errors.json`),
  home: (locale: Locale) => import(`./locales/${locale}/home.json`),
  create: (locale: Locale) => import(`./locales/${locale}/create.json`),
  gallery: (locale: Locale) => import(`./locales/${locale}/gallery.json`),
  studio: (locale: Locale) => import(`./locales/${locale}/studio.json`),
  auth: (locale: Locale) => import(`./locales/${locale}/auth.json`),
  analytics: (locale: Locale) => import(`./locales/${locale}/analytics.json`),
  email: (locale: Locale) => import(`./locales/${locale}/email.json`),
}

export async function loadMessages(locale: Locale): Promise<Record<string, unknown>> {
  return Object.fromEntries(await Promise.all(
    Object.entries(groups).map(async ([name, load]) => [name, (await load(locale)).default]),
  ))
}
