import { defineConfig } from '@playwright/test'

// Chromium only: CI cannot run the owner's iPhone SE, so these two viewports are the proxy
// (architecture 7.4). Performance throttling is added with Story 10.7.
export default defineConfig({
  testDir: 'tests/e2e',
  forbidOnly: !!process.env.CI,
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
