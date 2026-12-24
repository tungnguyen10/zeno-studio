import { afterEach, describe, expect, it, vi } from 'vitest'

type AfterEach = (to: { path: string }, from: unknown, failure?: unknown) => void

/** Starts the GA4 plugin on `firstPath` with stand-ins for the browser and Nuxt. */
async function startAnalytics(firstPath: string) {
  const route = { path: firstPath }
  let afterEachHook: AfterEach = () => {}
  let mounted = () => {}
  const gtag = vi.fn()
  vi.stubGlobal('defineNuxtPlugin', (setup: unknown) => setup)
  vi.stubGlobal('useRuntimeConfig', () => ({ public: { ga4Enabled: 'true', ga4MeasurementId: 'G-TEST123456', analyticsEnvironment: 'development', analyticsAppVersion: 'test' } }))
  vi.stubGlobal('useRouter', () => ({
    currentRoute: { value: route },
    afterEach: (hook: AfterEach) => { afterEachHook = hook; return () => {} },
  }))
  vi.stubGlobal('window', { gtag })
  vi.stubGlobal('location', { origin: 'https://studio.example' })
  vi.stubGlobal('document', { referrer: '', createElement: () => ({}), head: { append: () => {} } })
  const plugin = (await import('../../app/plugins/analytics.client')).default as unknown as (nuxtApp: unknown) => void
  plugin({ hook: (_: string, callback: () => void) => { mounted = callback; return () => {} }, vueApp: { onUnmount: () => {} } })
  mounted()
  return {
    go(path: string) { route.path = path; afterEachHook({ path }, {}) },
    pageViews: () => gtag.mock.calls.filter(call => call[0] === 'event' && call[1] === 'page_view').map(call => new URL(call[2].page_location).pathname),
  }
}

describe('page views across languages', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules() })

  it('counts the same page in another language once', async () => {
    const analytics = await startAnalytics('/create')
    analytics.go('/ja/create')
    analytics.go('/vi/create')
    expect(analytics.pageViews()).toEqual(['/create'])
    analytics.go('/ja/tools/file-filter')
    expect(analytics.pageViews()).toEqual(['/create', '/tools/file-filter'])
  })
})
