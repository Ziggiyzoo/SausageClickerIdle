import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Tests run as a debug build; the flag-off test stubs the global (src/app/debug.test.ts).
  define: { __DEBUG__: 'true' },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'tests/lint/**/*.test.ts', 'tests/make/**/*.test.ts', 'tests/perf/**/*.test.ts'],
  },
})
