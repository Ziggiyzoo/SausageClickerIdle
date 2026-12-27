import AxeBuilder from '@axe-core/playwright'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

// The scan Stories 10.2 and 10.3 settled on, for Story 10.7's wider pages: the A and AA tags (WCAG 2.2) and the adopted AAA
// contrast rule (1.4.6). `withRules` replaces the tag selection, so the enhanced rule is a second scan. No rule is disabled and
// nothing is excluded: a rule that cannot pass is a finding for the owner, not a line here.
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

// Returns "rule: target" lines, so a failing scan names what to fix. `scope` limits the scan to one region of the page.
export const axeViolations = async (page: Page, scope?: string): Promise<string[]> => {
  // The click feedback pops over its neighbors for 0.35 s, and axe reads the color behind an element where it is drawn.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'))
  const scan = () => {
    const builder = new AxeBuilder({ page })
    return scope === undefined ? builder : builder.include(scope)
  }
  const tagged = await scan().withTags(TAGS).analyze()
  const enhanced = await scan().withRules(['color-contrast-enhanced']).analyze()
  // Rules ran: a scan that checked nothing also reports no violations. Every scanned scope holds a button.
  expect(tagged.passes.map((r) => r.id)).toContain('button-name')
  // axe cannot decide some contrast checks (text over an animation, say) and files them as incomplete: that is not a pass.
  const undecided = [...tagged.incomplete, ...enhanced.incomplete].filter((i) => i.id.startsWith('color-contrast'))
  return [...tagged.violations, ...enhanced.violations, ...undecided].map(
    (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
  )
}
