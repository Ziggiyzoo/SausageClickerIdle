import { test, expect } from '@playwright/test'

// Proves the two projects really differ, so a later spec cannot silently run at one size.
test('project viewport is applied', async ({ page }, testInfo) => {
  await page.setContent('<!doctype html><meta name="viewport" content="width=device-width"><p>x</p>')
  const { width, height } = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))
  if (testInfo.project.name === 'portrait-phone') {
    expect(width).toBeLessThan(480)
    expect(height).toBeGreaterThan(width)
  } else {
    expect(width).toBeGreaterThanOrEqual(1024)
    expect(width).toBeGreaterThan(height)
  }
})
