import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'
import { CONTENT_PAGES } from './shared/content-pages'
import { LOCALES, LOCALIZED_PATHS } from './shared/i18n/locale'

export default defineNuxtConfig({
  compatibilityDate: '2026-10-13',
  // The browser suites turn DevTools off: it leaves a rejection unhandled when a test navigates mid-load,
  // and Nuxt's dev error overlay then shows it in every connected tab. `npm run dev` keeps it.
  devtools: { enabled: process.env.ZENO_DEVTOOLS !== 'off' },
  modules: ['@pinia/nuxt'],
  hooks: {
    // Dynamic chunks are prefetched by default, which would download every language, and every guide, on every page.
    'build:manifest'(manifest) {
      for (const [source, chunk] of Object.entries(manifest)) {
        if (source.includes('i18n/locales/') || source.includes('i18n/content/')) chunk.prefetch = chunk.preload = false
      }
    },
    'pages:extend'(pages) {
      for (const { path, key, kind } of CONTENT_PAGES) {
        const screen = kind === 'index' ? 'GuideIndexPage' : 'ContentPage'
        pages.push({ name: `content-${key}`, path, file: fileURLToPath(new URL(`./app/content/${screen}.vue`, import.meta.url)) })
      }
      for (const page of pages) {
        if (!LOCALIZED_PATHS.includes(page.path)) continue
        // Every prefix is registered because the enabled list is read at runtime; the middleware rejects the rest.
        page.alias = LOCALES.map(locale => `/${locale}${page.path === '/' ? '' : page.path}`)
        // Without a fixed key a language change remounts the page and loses what was typed.
        page.meta = { ...page.meta, key: page.path }
      }
    },
  },
  nitro: {
    vercel: {
      // Same region as the Neon database (aws-ap-southeast-1) and closest to Vietnamese users.
      functions: { runtime: 'nodejs24.x', regions: ['sin1'] },
    },
  },
  routeRules: {
    // Customer links carry a capability token in the query string.
    '/album/**': { headers: { 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex, nofollow' } },
    '/guest/**': { headers: { 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex, nofollow' } },
    '/studio/invite': { headers: { 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex, nofollow' } },
    '/studio/reset-password': { headers: { 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex, nofollow' } },
    '/studio/albums/**': { headers: { 'x-robots-tag': 'noindex, nofollow' } },
    '/studio/members': { headers: { 'x-robots-tag': 'noindex, nofollow' } },
    '/studio/analytics': { headers: { 'x-robots-tag': 'noindex, nofollow' } },
    '/admin/**': { headers: { 'x-robots-tag': 'noindex, nofollow' } },
    '/api/**': { headers: { 'x-robots-tag': 'noindex, nofollow' } },
  },
  app: {
    head: {
      meta: [{ name: 'theme-color', content: '#f8f7f3' }],
      link: [
        { rel: 'icon', href: '/favicon.ico' },
        { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/icons/favicon-32x32.png' },
        { rel: 'apple-touch-icon', href: '/icons/apple-touch-icon.png' },
      ],
    },
  },
  css: ['~/assets/css/main.css'],
  vite: {
    plugins: [tailwindcss()],
    // Only the Composition API is used. `<i18n-t>` needs the full install and messages compile at runtime.
    define: { __VUE_I18N_LEGACY_API__: false, __INTLIFY_PROD_DEVTOOLS__: false },
    // vue-i18n nests devtools-api 6, which Nuxt leaves unbundled: dev then serves modules from an `api/`
    // folder, indistinguishable from API calls in request logs and mocks. Use the root copy instead.
    resolve: { dedupe: ['@vue/devtools-api'] },
    // Dev only: these deps are reached only from lazily loaded routes, so a cold dev server discovered them
    // mid-session, re-optimized and answered in-flight imports with 504 "Outdated Optimize Dep" (CI E2E overlay).
    // Keep this in step with the third-party packages imported under app/.
    optimizeDeps: { include: ['@vue/devtools-core', '@tanstack/vue-virtual', 'better-auth/vue', 'qrcode', 'vue-i18n'] },
  },
  runtimeConfig: {
    databaseUrl: '',
    databaseDirectUrl: '',
    betterAuthSecret: '',
    betterAuthUrl: '',
    googleApiKey: '',
    driveVerified: '',
    googleClientId: '',
    googleClientSecret: '',
    analyticsIdSecret: '',
    ga4PropertyId: '',
    ga4PropertyTimezone: '',
    ga4ServiceAccountJson: '',
    public: {
      // Absolute origin for canonical, sitemap and structured data; falls back to the request origin.
      siteUrl: '',
      // Comma-separated enabled languages, the first being the default. Empty means Vietnamese only.
      locales: '',
      analyticsEnvironment: process.env.VERCEL_ENV === 'production' ? 'production' : process.env.VERCEL_ENV === 'preview' ? 'staging' : 'development',
      analyticsAppVersion: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) || 'local',
      ga4Enabled: '',
      ga4MeasurementId: '',
      studioGalleryAnalyticsEnabled: '',
    },
  },
})
