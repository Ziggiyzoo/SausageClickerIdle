import { defineConfig } from '@playwright/test'

// `npm run perf` (Story 10.8, architecture 7.4): the throttled performance run. Separate from playwright.config.ts on purpose: it
// takes 10 minutes, so it is not part of `npm run test:e2e` or the per-PR checks. PERF_SESSION_SECONDS shortens the session for
// a smoke run (the report then says it is not the gate).
const seconds = Number(process.env.PERF_SESSION_SECONDS ?? 600)
if (!Number.isFinite(seconds) || seconds < 10) throw new Error('PERF_SESSION_SECONDS must be a number of at least 10')

export default defineConfig({
  testDir: 'tests/perf',
  // The unit tests beside the run are vitest's.
  testMatch: '**/*.spec.ts',
  workers: 1,
  retries: 0,
  // The session, the cold loads and the catch-up case, with room; a run that hangs is stopped.
  timeout: (seconds + 240) * 1000,
  globalTimeout: (seconds + 480) * 1000,
  webServer: {
    // The production build, checked for debug markers and the size limit before it is served; `dist-perf` is its own folder so
    // `dist/` and `dist-e2e/` stay as they are.
    command:
      'npx --no-install vite build --outDir dist-perf --emptyOutDir && node scripts/check-release-bundle.mjs dist-perf && node tests/perf/serve.ts dist-perf 4174',
    timeout: 180_000,
    url: 'http://127.0.0.1:4174',
    reuseExistingServer: false,
  },
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4174',
    browserName: 'chromium',
    // The reference phone's CSS size and pixel ratio (iPhone SE, 3rd generation: 375 x 667 at 2x).
    viewport: { width: 375, height: 667 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  },
})
