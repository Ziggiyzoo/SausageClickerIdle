import { GRILL_MASTER_ID } from '../core/index.ts'
import type { GameState } from '../core/index.ts'
import type { GameConfig } from '../core/config/index.ts'

// What the play screen needs from its controller (src/app/play-controller.ts) and the words both share. The controller keeps
// the UI-only state (the last click's feedback, what was said); the components read the game itself through `useGame`.
export type PlayProps = {
  // The last click, by sequence number: a new sequence remounts the feedback, so its CSS animation plays again. `text` is fixed
  // at the click (what it paid, or that the cap ignored it), so a later change of the click's value does not rewrite it. Null
  // before the first click.
  readonly feedback: { readonly sequence: number; readonly counted: boolean; readonly text: string } | null
  // What was last said about a click or a buy that did not go through, or what a buy did. Empty when there is nothing.
  readonly actionNote: string
  readonly eventNote: string
  readonly boostNote: string
  readonly locationNote: string
  // The last Upgrades and Shares purchase messages, shown as text in their tabs. They are spoken through `actionNote`, because the
  // region that speaks must be in the page whichever tab is open.
  readonly upgradeNote: string
  readonly sharesNote: string
  // What was unlocked since the page loaded: a load's own unlocks are retroactive and never announced.
  readonly achievementNote: string
  // Changes with every message in that region, so the same words twice are announced twice (WCAG 4.1.3).
  readonly seq: Readonly<Record<'action' | 'event' | 'boost' | 'location' | 'achievement', number>>
  // The end-of-slice screen's session state (Story 10.5): whether Keep playing was pressed, and the names of the end-of-slice
  // achievements this session saw unlock, so a reload shows the screen again without announcing an unlock a second time.
  readonly endOfSlice: { readonly dismissed: boolean; readonly unlocked: readonly string[] }
  readonly onKeepPlaying: () => void
  readonly onClick: () => void
  readonly onBuy: (item: string) => void
  // Both return whether they did anything, so the key handler marks only a key that acted as handled.
  readonly onBuyNth: (index: number) => boolean
  readonly onCycleBuyAmount: () => boolean
  readonly onMoveOn: () => void
  readonly onBuyDividend: (region: number, location: number) => void
  readonly onBuyNightShift: () => void
  readonly onBuyFranchise: (id: string) => void
}

// A screen with no controller (a component test of one part): nothing said, nothing done.
export const NO_PLAY: PlayProps = {
  feedback: null,
  actionNote: '',
  eventNote: '',
  boostNote: '',
  locationNote: '',
  upgradeNote: '',
  sharesNote: '',
  achievementNote: '',
  seq: { action: 0, event: 0, boost: 0, location: 0, achievement: 0 },
  endOfSlice: { dismissed: false, unlocked: [] },
  onKeepPlaying: () => {},
  onClick: () => {},
  onBuy: () => {},
  onBuyNth: () => false,
  onCycleBuyAmount: () => false,
  onMoveOn: () => {},
  onBuyDividend: () => {},
  onBuyNightShift: () => {},
  onBuyFranchise: () => {},
}

// Two decimals at most, without a trailing zero: x0.75, not x0.7500000000000001.
export const shownNumber = (n: number): string => String(Number(n.toFixed(2)))

export const effectOf = (target: 'yours' | 'rival', multiplier: number): string =>
  `${target === 'yours' ? 'your' : 'rival'} income x${shownNumber(multiplier)}`

// Whole seconds up to `endsAt`. The tiny allowance is a trap: `endsAt - time` of a 30 second span can come out as
// 30.000000000000004, which rounded up would read 31.
export const wholeSecondsLeft = (endsAt: number, time: number): number => Math.max(0, Math.ceil(endsAt - time - 1e-9))

export const secondsLeft = (seconds: number): string => `${seconds} ${seconds === 1 ? 'second' : 'seconds'} left`

// The Equipment list, Grill Master first. The screen draws it and the digit keys count it, so the two cannot disagree.
export const equipmentRows = (
  config: Pick<GameConfig, 'items' | 'regions'>,
  region: number,
): readonly { readonly id: string; readonly name: string }[] => [
  { id: GRILL_MASTER_ID, name: 'Grill Master' },
  ...(config.regions[region]?.itemIds ?? []).flatMap((id) => {
    const item = config.items.find((candidate) => candidate.id === id)
    return item === undefined ? [] : [{ id, name: item.name }]
  }),
]

type MoveOnState = Pick<GameState, 'region' | 'location' | 'win' | 'endOfSlice'>

// The Move on eligibility rule, shared by the button, the Map row and the win note. The `win === null || endOfSlice` guard keeps the
// region's last stall from ever offering a destination (D17); a valid save only sets `endOfSlice` there, so it is a backstop.
export const moveOnDestination = (config: Pick<GameConfig, 'regions'>, state: MoveOnState) => {
  if (state.win === null || state.endOfSlice) return undefined
  const next = config.regions[state.region]?.locations[state.location + 1]
  return next?.name ? next : undefined
}

export const wonNote = (config: Pick<GameConfig, 'regions'>, state: MoveOnState): string => {
  const region = config.regions[state.region]
  const here = region?.locations[state.location]?.name ?? 'this location'
  return moveOnDestination(config, state) !== undefined
    ? `You have won ${here}. Press Move on when you are ready.`
    : `You have won ${here}, the last location of ${region?.name ?? 'the region'}.`
}
