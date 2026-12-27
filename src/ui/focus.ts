// The focus table (WCAG 2.4.3). When a control that holds focus leaves the page, focus goes to the first target of its row that
// is on the page, and never to <body>. Every row ends at Click Grill Master and then the page root, so a row whose own targets
// are missing still lands somewhere a player can carry on from. `returnFocus` repairs focus after a control leaves; dialogs and
// the mini-game host also move focus in when they open. tests/e2e/accessibility.spec.ts has a case for each row that a page
// can reach; the Spec Change Log names the rest.
export type FocusTarget =
  | 'customer'
  | 'location'
  | 'welcomeBack'
  | 'beforeYouGo'
  | 'offers'
  | 'tabPanel'
  | 'importHeading'
  | 'importPreview'
  | 'loadFailed'
  | 'play'
  | 'main'

export const FOCUS_SELECTORS: Readonly<Record<FocusTarget, string>> = {
  customer: 'section[aria-label="Customer"]',
  location: 'section[aria-label="Location status"]',
  welcomeBack: '[role="dialog"][aria-labelledby="welcome-back-heading"]',
  beforeYouGo: 'section[aria-labelledby="before-you-go-heading"]',
  offers: 'section[aria-label="Offline offers"]',
  tabPanel: '[role="tabpanel"]',
  importHeading: '#import-heading',
  importPreview: '#import-preview-heading',
  loadFailed: '#load-failed-heading',
  play: '.click-button',
  main: 'main',
}

export const FOCUS_TABLE = {
  // The customer's buttons go with the customer, so the region they sat in takes focus.
  customerDismissed: ['customer'],
  customerTaken: ['customer'],
  customerLeft: ['customer'],
  customerGameClosed: ['customer'],
  // Move on removes its own button.
  movedOn: ['location'],
  // A closed dialog's buttons are gone; the player goes on from the game.
  welcomeBackClosed: ['play'],
  keptPlaying: ['play'],
  // An offer played from the dialog returns to it; the Upgrades panel's returns to its panel.
  offerClosedFromDialog: ['welcomeBack', 'beforeYouGo', 'tabPanel', 'offers'],
  beforeYouGoClosed: ['beforeYouGo', 'tabPanel', 'offers'],
  // A purchase that reaches its top level removes its button; the panel it was in holds focus.
  purchaseMaxed: ['tabPanel'],
  importPreview: ['importPreview', 'importHeading'],
  importCanceled: ['importHeading'],
  importWorking: ['importHeading'],
  importFailed: ['importHeading'],
  newGameKept: ['loadFailed'],
  noticeDismissed: ['play'],
  problemDismissed: ['play'],
} as const satisfies Record<string, readonly FocusTarget[]>

export type FocusRow = keyof typeof FOCUS_TABLE

// The welcome-back offer is drawn in the dialog only while the shell runs, so an offer played from anywhere else is the
// Before you go panel's. A closed offer game returns to the control that opened it.
export const offerFocusRow = (from: 'dialog' | undefined): FocusRow =>
  from === 'dialog' ? 'offerClosedFromDialog' : 'beforeYouGoClosed'
export const FOCUS_ROWS = Object.keys(FOCUS_TABLE) as readonly FocusRow[]

export type Focusable = { focus(): void }
const fromPage = (selector: string): Focusable | null => document.querySelector<HTMLElement>(selector)

export const returnFocus = (
  row: FocusRow,
  find: (selector: string) => Focusable | null = fromPage,
): FocusTarget | null => {
  const targets: readonly FocusTarget[] = [...FOCUS_TABLE[row], 'play', 'main']
  for (const target of targets) {
    const element = find(FOCUS_SELECTORS[target])
    if (element === null) continue
    element.focus()
    return target
  }
  return null
}

// A specific element if it is on the page, else the row: a session's play area or Resume button can be gone by the time
// the frame that draws it has run.
export const focusOrReturn = (
  selector: string,
  row: FocusRow,
  find: (selector: string) => Focusable | null = fromPage,
): void => {
  const element = find(selector)
  if (element === null) returnFocus(row, find)
  else element.focus()
}

// A dialog that opens takes focus unless the player is typing, choosing from a list or playing a game: it would pull them out of
// it, and its arrival is announced politely instead.
export const focusIsFree = (active: Element | null): boolean => {
  if (active === null) return true
  const tag = (active.tagName ?? '').toUpperCase()
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return false
  if ((active as HTMLElement).isContentEditable) return false
  // A fake or detached node has no `closest`; it is not inside a game.
  return typeof active.closest !== 'function' || active.closest('section[aria-label="Mini-game"]') === null
}
