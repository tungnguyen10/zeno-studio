import enContent from '~~/i18n/content/en/meta.json'
import jaContent from '~~/i18n/content/ja/meta.json'
import viContent from '~~/i18n/content/vi/meta.json'
import en from '~~/i18n/locales/en/home.json'
import ja from '~~/i18n/locales/ja/home.json'
import vi from '~~/i18n/locales/vi/home.json'
import type { ContentMeta } from '~~/i18n/content/types'
import { CONTENT_PAGES } from '~~/shared/content-pages'
import { LOCALE_LABELS, enabledLocales, isLocalizedPath, localePath } from '~~/shared/i18n/locale'
import { FAQ_KEYS, FEATURE_KEYS, ORGANIZATION, PUBLIC_PAGES, SITE_NAME } from '~~/shared/site'

const DICTIONARIES = { en, vi, ja }
const CONTENT: Record<string, Record<string, ContentMeta>> = { en: enContent, vi: viContent, ja: jaContent }

// Plain-language summary for AI assistants and answer engines (https://llmstxt.org).
export default defineEventHandler((event) => {
  const origin = siteUrl(event)
  const enabled = enabledLocales(useRuntimeConfig(event).public.locales)
  const home = DICTIONARIES[enabled[0]!]
  const { llms } = home
  const names: Record<string, string> = { product: SITE_NAME, legalName: ORGANIZATION.legalName, company: ORGANIZATION.name, url: ORGANIZATION.url }
  setHeader(event, 'content-type', 'text/plain; charset=utf-8')
  setHeader(event, 'cache-control', 'public, max-age=3600')
  return [
    `# ${SITE_NAME}`,
    '',
    `> ${llms.tagline}. ${home.pages.home.description}`,
    '',
    llms.about.replace(/\{(\w+)\}/g, (_, name: string) => names[name]!),
    '',
    `## ${llms.pages}`,
    '',
    ...enabled.flatMap((locale) => {
      const { pages } = DICTIONARIES[locale]
      return [
        ...(enabled.length > 1 ? [`### ${LOCALE_LABELS[locale]}`, ''] : []),
        // A page without localized URLs is listed once, with the default language.
        ...PUBLIC_PAGES.filter(({ path }) => locale === enabled[0] || isLocalizedPath(path))
          .map(({ path, key }) => `- [${pages[key].title}](${origin}${localePath(path, locale, enabled)}): ${pages[key].description}`),
        ...CONTENT_PAGES.map(({ path, key }) => `- [${CONTENT[locale]![key]!.title}](${origin}${localePath(path, locale, enabled)}): ${CONTENT[locale]![key]!.description}`),
        '',
      ]
    }),
    `## ${llms.how}`,
    '',
    ...FEATURE_KEYS.map((key, index) => `${index + 1}. ${home.features[key].title}: ${home.features[key].body}`),
    '',
    `## ${llms.faq}`,
    '',
    ...FAQ_KEYS.flatMap(key => [`### ${home.faq[key].q}`, '', home.faq[key].a, '']),
    `## ${llms.contact}`,
    '',
    `- ${llms.email}: ${ORGANIZATION.email}`,
    `- ${llms.phone}: ${ORGANIZATION.telephone}`,
    `- ${llms.address}: ${ORGANIZATION.address.streetAddress}, ${ORGANIZATION.address.addressLocality}`,
    '',
  ].join('\n')
})
