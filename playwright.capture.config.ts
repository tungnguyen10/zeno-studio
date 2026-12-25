import { defineConfig, devices } from '@playwright/test'

// Not a test suite: `npm run capture:guides` photographs the real screens for the guides.
export default defineConfig({
  testDir: './tests/capture',
  use: { ...devices['Desktop Chrome'], baseURL: 'http://127.0.0.1:43627' },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 43627',
    env: { NUXT_PUBLIC_LOCALES: 'en,vi,ja', ZENO_DEVTOOLS: 'off' },
    url: 'http://127.0.0.1:43627',
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
