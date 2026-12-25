import { enabledLocales, localePath } from '~~/shared/i18n/locale'
import { CONTENT_PAGES } from '~~/shared/content-pages'
import { PUBLIC_PAGES } from '~~/shared/site'

export default defineEventHandler((event) => {
  const origin = siteUrl(event)
  const enabled = enabledLocales(useRuntimeConfig(event).public.locales)
  // A page without localized URLs gives the same path for every language.
  const paths = new Set(PUBLIC_PAGES.filter(page => page.sitemap !== false).flatMap(page => enabled.map(locale => localePath(page.path, locale, enabled))))
  const urls = [
    ...[...paths].map(path => `  <url><loc>${origin}${path}</loc></url>`),
    ...CONTENT_PAGES.flatMap(page => enabled.map(locale => `  <url><loc>${origin}${localePath(page.path, locale, enabled)}</loc><lastmod>${page.updated}</lastmod></url>`)),
  ].join('\n')
  setHeader(event, 'content-type', 'application/xml; charset=utf-8')
  setHeader(event, 'cache-control', 'public, max-age=3600')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`
})
