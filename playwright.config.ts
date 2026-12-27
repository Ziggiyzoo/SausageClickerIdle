import { defineConfig } from '@playwright/test'

// Chromium only: CI cannot run the owner's iPhone SE, so these two viewports are the proxy
// (architecture 7.4). The throttled performance run is separate: playwright.perf.config.ts (`npm run perf`, Story 10.8).
export default defineConfig({
  testDir: 'tests/e2e',
  forbidOnly: !!process.env.CI,
  // Bounds a hang: the suite takes about 5 and a half minutes, and a CI run once printed nothing for 24 minutes before it failed.
  globalTimeout: 10 * 60_000,
  webServer: {
    // The e2e bundle (mode `e2e`) carries the runtime probe in tests/e2e/runtime.spec.ts. It goes to its
    // own folder so `npm run build` and the smoke check still see the shipped bundle in dist/.
    command:
      'npx vite build --mode e2e --outDir dist-e2e && npx vite preview --mode e2e --outDir dist-e2e --host 127.0.0.1 --port 4173 --strictPort',
    timeout: 120_000,
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: false,
  },
  use: { baseURL: 'http://127.0.0.1:4173' },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  projects: [
    {
      name: 'portrait-phone',
      use: { browserName: 'chromium', viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true },
    },
    {
      name: 'desktop',
      use: { browserName: 'chromium', viewport: { width: 1280, height: 720 } },
    },
  ],
})
