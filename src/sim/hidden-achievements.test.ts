// Story 8.3: the three hidden jokes of the shipped config (core tests may not import src/data, so these live in sim/).
// Each row sets the state where the joke should fire and where it should not; the harness rows check the profiles.
import { describe, expect, it } from 'vitest'
import { fromNumber } from '../core/big/index.ts'
import { GRILL_MASTER_ID } from '../core/config/index.ts'
import { createCore } from '../core/index.ts'
import type { GameState } from '../core/index.ts'
import { deepFreeze } from '../core/state/freeze.ts'
import { config } from '../data/index.ts'
import { HIDDEN_THRESHOLDS as H } from '../data/achievements.ts'
import { PROFILES } from './profiles.ts'
import { runOne } from './run.ts'

const core = createCore(config)
const base = (patch: Partial<GameState> = {}): GameState => {
  const s = core.initialState(7)
  return deepFreeze({ ...s, time: 400, revision: s.revision + 1, ...patch })
}
const WON = { heldSince: 400, peakShare: 0.96 }
const held = (s: GameState) => core.checkWin(s).achievements
const record = {
  region: 0,
  location: 0,
  peakShare: 0.96,
  secondsHeld: 0,
  dominance: 0.4,
  startDividendPct: 0.05,
  dominanceBonus: 0,
}

describe('AC1 to AC4: the three hidden jokes are shipped, hidden, and keyed', () => {
  const hidden = () => config.achievements.filter((a) => a.hidden === true)

  it('ships Cod Almighty, Mushy Pea Soup and Wrong Sauce as the only hidden entries, after the hand-made list', () => {
    expect(hidden().map((a) => a.id)).toEqual(['cod-almighty', 'mushy-pea-soup', 'wrong-sauce'])
    expect(config.achievements.slice(-3).map((a) => a.id)).toEqual(['cod-almighty', 'mushy-pea-soup', 'wrong-sauce'])
    expect(config.achievements.filter((a) => a.hidden !== true)).toHaveLength(11)
  })

  it('takes the Wrong Sauce level from a key at the GDD value (owner decision OD1)', () => {
    expect(H).toEqual({ wrongSauceLevel: 100 })
    const sauce = config.achievements.find((a) => a.id === 'wrong-sauce')!
    expect(sauce.condition).toEqual({
      kind: 'counterWithoutItem',
      counter: 'grillMasterLevel',
      threshold: H.wrongSauceLevel,
      item: 'condiment-station',
    })
  })

  it('names the Free mushy peas promotion for Mushy Pea Soup, and the win with no click for Cod Almighty', () => {
    const by = (id: string) => config.achievements.find((a) => a.id === id)!.condition
    expect(by('mushy-pea-soup')).toEqual({ kind: 'event', event: 'eventExpired', id: 'free-mushy-peas' })
    expect(by('cod-almighty')).toEqual({ kind: 'winWithoutClicks' })
    expect(config.events.some((e) => e.id === 'free-mushy-peas')).toBe(true)
  })

  it('carries `hidden` on the derived list for the three and not for the others', () => {
    const list = core.achievements.list(core.initialState(1))
    expect(list.filter((a) => a.hidden).map((a) => a.id)).toEqual(['cod-almighty', 'mushy-pea-soup', 'wrong-sauce'])
    expect(list).toHaveLength(14)
    expect(list.every((a) => !a.unlocked)).toBe(true)
  })

  // Story 10.3: the screen draws the list as it is, so the shipped names must not be in it while the jokes are locked.
  it('does not return the shipped names of the three hidden jokes while they are locked, and does once earned', () => {
    const fresh = core.achievements.list(core.initialState(1))
    const text = JSON.stringify(fresh)
    for (const name of ['Cod Almighty', 'Mushy Pea Soup', 'Wrong Sauce']) expect(text).not.toContain(name)
    expect(fresh.filter((a) => a.hidden)).toHaveLength(3)
    expect(fresh.filter((a) => a.hidden).every((a) => a.name === 'Hidden achievement')).toBe(true)
    const earned = core.achievements.list({ ...core.initialState(1), achievements: ['cod-almighty'] })
    expect(earned.find((a) => a.id === 'cod-almighty')!.name).toBe('Cod Almighty')
  })
})

describe('the shipped table: fires at the right time and not otherwise', () => {
  const won = { win: WON, endOfSlice: true, conquered: [record] }
  it.each([
    ['Wrong Sauce one level short', { grillMaster: H.wrongSauceLevel - 1 }, {}, []],
    ['Wrong Sauce at the level', { grillMaster: H.wrongSauceLevel }, {}, ['wrong-sauce']],
    [
      'Wrong Sauce at the level with a Condiment Station',
      { grillMaster: H.wrongSauceLevel },
      { 'condiment-station': 1 },
      [],
    ],
    ['Cod Almighty on a win with no click in the location', won, {}, ['cod-almighty']],
    ['Cod Almighty on a win after one click', { ...won, clicks: 1, locationClicks: 1 }, {}, []],
    ['Cod Almighty with no win yet', {}, {}, []],
  ])('%s', (_name, patch, owned, expected) => {
    const state = base({ owned, ...patch } as Partial<GameState>)
    const ids = held(state).filter((id) => ['cod-almighty', 'wrong-sauce', 'mushy-pea-soup'].includes(id))
    expect(ids).toEqual(expected)
  })

  it('does not unlock Mushy Pea Soup from any state alone: it waits for the event to expire', () => {
    expect(held(base({ grillMaster: 3, cash: fromNumber(1e6) }))).not.toContain('mushy-pea-soup')
  })

  it('reaches Wrong Sauce by buying Grill Master to the level with Cash to spare and no station', () => {
    let s = base({ grillMaster: H.wrongSauceLevel - 1, cash: fromNumber(1e300) })
    s = core.apply(s, { type: 'buy', item: GRILL_MASTER_ID })
    expect(s.achievements).toContain('wrong-sauce')
  })
})

describe('the harness: the profiles earn the jokes their play reaches', () => {
  const idsOf = (profile: string, seed: number) =>
    [...runOne(core, PROFILES[profile]!, seed, {}).stats.achievements.ids].sort()

  it('an idle run never clicks, so it wins with no click and earns Cod Almighty; the promotion runs out in it too', () => {
    expect(idsOf('idle', 1)).toEqual(
      ['cod-almighty', 'dividend-day', 'fete-worse-than-death', 'hot-off-the-grill', 'mushy-pea-soup'].sort(),
    )
  })

  it('an active run clicks in every location, so it never earns Cod Almighty, and leaves a promotion to run out', () => {
    expect(idsOf('active', 1)).toEqual(
      ['dividend-day', 'fete-worse-than-death', 'hot-off-the-grill', 'mushy-pea-soup', 'mustard-keen'].sort(),
    )
  })

  it.each(['baseline', 'activeHeld'])(
    'a %s run over seeds 1 to 5 never earns Wrong Sauce and keeps Mushy Pea Soup',
    (profile) => {
      for (const seed of [1, 2, 3, 4, 5]) {
        const ids = idsOf(profile, seed)
        expect(ids, `${profile} seed ${seed}`).toContain('mushy-pea-soup')
        expect(ids, `${profile} seed ${seed}`).not.toContain('wrong-sauce')
      }
    },
    60_000,
  )
})
