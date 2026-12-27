// Test-only: claims one of the three reward routes with the lowest score of a band, through the real actions. The shipped
// actions take a game and a score, never a band (Story 9.6), so a test that wants a band plays it as the harness does: it opens
// a session and hands the core the band's `minScore`. An ESLint rule (eslint.config.js, `noTestingImports`) keeps every non-test file under src from importing it.
import type { Action, ApplyResult, Core, GameState } from '../index.ts'

export type Route = 'welcomeBack' | 'beforeYouGo' | 'customer'
type Done = { readonly state: GameState; readonly result: ApplyResult }

export const bandScore = (core: Core, band: string, gameId = 'sausage-catch'): number => {
  const found = core.config.minigames.find((g) => g.id === gameId)?.bands.find((b) => b.id === band)
  if (found === undefined) throw new Error(`no band "${band}" in ${gameId}`)
  return found.minScore
}

// A refused start returns the state it was given, so a test can still say "unchanged" by identity.
export const claimThrough = (core: Core, state: GameState, route: Route, band: string): Done => {
  const gameId = 'sausage-catch'
  const open: Action =
    route === 'customer' ? { type: 'startCustomerGame', gameId } : { type: 'startOfflineGame', route, gameId }
  const started = core.applyResult(state, open)
  if (started.result !== 'ok') return started
  const score = bandScore(core, band, gameId)
  return core.applyResult(
    started.state,
    route === 'customer' ? { type: 'claimCustomerGame', gameId, score } : { type: 'claimOfflineGame', gameId, score },
  )
}
