import tailwindcss from '@tailwindcss/vite'

export default defineNuxtConfig({
  compatibilityDate: '2026-10-13',
  modules: ['@pinia/nuxt'],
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
      htmlAttrs: { lang: 'vi' },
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
    // Dev only: these deps are reached only from lazily loaded routes, so a cold dev server discovered them
    // mid-session, re-optimized and answered in-flight imports with 504 "Outdated Optimize Dep" (CI E2E overlay).
    // Keep this in step with the third-party packages imported under app/.
    optimizeDeps: { include: ['@vue/devtools-core', '@tanstack/vue-virtual', 'better-auth/vue', 'qrcode'] },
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
      analyticsEnvironment: process.env.VERCEL_ENV === 'production' ? 'production' : process.env.VERCEL_ENV === 'preview' ? 'staging' : 'development',
      analyticsAppVersion: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) || 'local',
      ga4Enabled: '',
      ga4MeasurementId: '',
      studioGalleryAnalyticsEnabled: '',
    },
  },
})
