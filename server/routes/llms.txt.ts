import en from '~~/i18n/locales/en/home.json'
import ja from '~~/i18n/locales/ja/home.json'
import vi from '~~/i18n/locales/vi/home.json'
import { enabledLocales } from '~~/shared/i18n/locale'
import { FAQ_KEYS, FEATURE_KEYS, ORGANIZATION, PUBLIC_PAGES, SITE_NAME } from '~~/shared/site'

const DICTIONARIES = { en, vi, ja }

// Plain-language summary for AI assistants and answer engines (https://llmstxt.org).
export default defineEventHandler((event) => {
  const origin = siteUrl(event)
  const home = DICTIONARIES[enabledLocales(useRuntimeConfig(event).public.locales)[0]!]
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
    ...PUBLIC_PAGES.map(({ path, key }) => `- [${home.pages[key].title}](${origin}${path}): ${home.pages[key].description}`),
    '',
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
