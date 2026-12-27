// Story 10.6, AC 4 (WCAG 2.4.3): focus goes back through one helper to the target the focus table names, never to <body>. The
// real pages are checked by tests/e2e/accessibility.spec.ts, one case per row.
import { describe, expect, it } from 'vitest'
import {
  FOCUS_ROWS,
  FOCUS_SELECTORS,
  FOCUS_TABLE,
  focusIsFree,
  focusOrReturn,
  offerFocusRow,
  returnFocus,
} from './focus.ts'
import type { FocusTarget } from './focus.ts'

// A page that has only the named targets, and records who took focus.
const page = (present: readonly FocusTarget[]) => {
  const taken: FocusTarget[] = []
  const find = (selector: string) => {
    const name = (Object.keys(FOCUS_SELECTORS) as FocusTarget[]).find((t) => FOCUS_SELECTORS[t] === selector)
    return name !== undefined && present.includes(name) ? { focus: () => void taken.push(name) } : null
  }
  return { taken, find }
}

describe('the focus table (Story 10.6, AC 4)', () => {
  it('names a row for every control that can leave the page while it has focus', () => {
    expect([...FOCUS_ROWS].sort()).toEqual(
      [
        'beforeYouGoClosed',
        'customerDismissed',
        'customerGameClosed',
        'customerLeft',
        'customerTaken',
        'importCanceled',
        'importFailed',
        'importPreview',
        'importWorking',
        'keptPlaying',
        'movedOn',
        'newGameKept',
        'noticeDismissed',
        'offerClosedFromDialog',
        'problemDismissed',
        'purchaseMaxed',
        'welcomeBackClosed',
      ].sort(),
    )
  })

  it('lands every row on its own first target when the page has it, and on the page root when it has nothing else', () => {
    for (const row of FOCUS_ROWS) {
      const first = FOCUS_TABLE[row][0]
      const own = page([first, 'main'])
      expect(returnFocus(row, own.find)).toBe(first)
      expect(own.taken).toEqual([first])
      expect(returnFocus(row, page(['main']).find)).toBe('main')
    }
  })

  it('moves focus to the first target of the row that is on the page, and says which', () => {
    const { taken, find } = page(['customer', 'play', 'main'])
    expect(returnFocus('customerDismissed', find)).toBe('customer')
    expect(taken).toEqual(['customer'])
  })

  it('falls along the row when the first target is absent', () => {
    const { taken, find } = page(['tabPanel', 'offers', 'play', 'main'])
    expect(returnFocus('beforeYouGoClosed', find)).toBe('tabPanel')
    expect(taken).toEqual(['tabPanel'])
  })

  it('falls back to Click Grill Master, then to the page root, when the whole row is absent', () => {
    expect(returnFocus('movedOn', page(['play', 'main']).find)).toBe('play')
    const bare = page(['main'])
    expect(returnFocus('movedOn', bare.find)).toBe('main')
    expect(bare.taken).toEqual(['main'])
  })

  it('reports null when nothing at all can take focus', () => {
    expect(returnFocus('movedOn', page([]).find)).toBeNull()
  })

  it('sends the welcome-back dialog row to the dialog first, and the Upgrades panel row to the panel first', () => {
    expect(FOCUS_TABLE.offerClosedFromDialog[0]).toBe('welcomeBack')
    expect(FOCUS_TABLE.beforeYouGoClosed[0]).toBe('beforeYouGo')
    expect(FOCUS_TABLE.beforeYouGoClosed).toContain('tabPanel')
  })
})

describe('focusOrReturn (Story 10.6, review finding 12)', () => {
  it('focuses the named element when it is on the page', () => {
    const taken: string[] = []
    const find = (selector: string) => ({ focus: () => void taken.push(selector) })
    focusOrReturn('#here', 'customerGameClosed', find)
    expect(taken).toEqual(['#here'])
  })

  it('falls to the row, and never to the body, when the element is not on the page', () => {
    const { taken, find } = page(['customer', 'play', 'main'])
    focusOrReturn('#gone', 'customerGameClosed', find)
    expect(taken).toEqual(['customer'])
  })
})

describe('offerFocusRow (Story 10.6, review finding 3)', () => {
  it('returns to the welcome-back dialog for an offer played from it, and to the Upgrades panel otherwise', () => {
    expect(offerFocusRow('dialog')).toBe('offerClosedFromDialog')
    expect(offerFocusRow(undefined)).toBe('beforeYouGoClosed')
  })
})

describe('focusIsFree (Story 10.6, the dialogs take focus only when nothing is being typed or played)', () => {
  const el = (tag: string, attrs: Record<string, string> = {}, inside = false) => ({
    tagName: tag.toUpperCase(),
    isContentEditable: false,
    getAttribute: (name: string) => attrs[name] ?? null,
    closest: (selector: string) => (inside && selector.includes('Mini-game') ? {} : null),
  })
  it('is free with nothing focused, or on a button', () => {
    expect(focusIsFree(null)).toBe(true)
    expect(focusIsFree(el('button') as unknown as Element)).toBe(true)
  })
  it('is not free on a text field, a select, a textarea or a file input', () => {
    for (const tag of ['textarea', 'select', 'input']) expect(focusIsFree(el(tag) as unknown as Element)).toBe(false)
  })
  it('is not free while the focus is inside an open mini-game', () => {
    expect(focusIsFree(el('div', {}, true) as unknown as Element)).toBe(false)
  })
})
