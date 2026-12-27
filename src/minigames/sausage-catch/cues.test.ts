// Story 10.6, AC 9 (D37, WCAG 1.1.1, 4.1.3): Sausage Catch tells a screen reader what happened (a catch, a burnt catch and a
// miss) in words, from the difference between two game states. The pacing is the controller's (src/app/minigame-cues.test.ts).
import { describe, expect, it } from 'vitest'
import { balance } from '../../data/balance.ts'
import { createSausageCatch, sausageCatchParams } from './game.ts'
import type { CatchState } from './game.ts'

const game = createSausageCatch(sausageCatchParams(balance))
const cues = game.cues!
const base = game.init(7, { timeScale: 1 })
const at = (patch: Partial<CatchState>): CatchState => ({ ...base, ...patch })
// Two sausages in the deal, a good one then a burnt one, and a third good one.
const dealt = [
  { lane: 2, burnt: false },
  { lane: 2, burnt: true },
  { lane: 0, burnt: false },
] as const
const deal = at({ dealt })

describe('Sausage Catch cues (Story 10.6, AC 9)', () => {
  it('is part of the game, so the host stays game-agnostic', () => {
    expect(typeof cues.diff).toBe('function')
    expect(typeof cues.say).toBe('function')
  })

  it('names a catch when a good sausage lands in the catcher lane', () => {
    expect(cues.diff(deal, at({ dealt, landed: 1, caught: 1, score: 1 }))).toEqual(['caught'])
  })

  it('names a burnt catch when a burnt sausage lands in the catcher lane', () => {
    expect(cues.diff(at({ dealt, landed: 1, caught: 1 }), at({ dealt, landed: 2, caught: 1, burntCaught: 1 }))).toEqual(
      ['burnt'],
    )
  })

  it('names a miss when a good sausage lands outside the catcher lane', () => {
    expect(cues.diff(at({ dealt, landed: 2 }), at({ dealt, landed: 3 }))).toEqual(['missed'])
  })

  it('says nothing for a burnt sausage that lands away from the catcher (it was dodged)', () => {
    expect(cues.diff(at({ dealt, landed: 1 }), at({ dealt, landed: 2 }))).toEqual([])
  })

  it('says nothing when nothing landed', () => {
    expect(cues.diff(deal, deal)).toEqual([])
  })

  it('names what landed in one step: the catches first, then the misses', () => {
    expect(cues.diff(deal, at({ dealt, landed: 3, caught: 1 }))).toEqual(['caught', 'missed'])
  })

  it('turns the names that built up into one sentence with the counts, in words', () => {
    expect(cues.say(['caught'])).toBe('Caught 1 sausage.')
    expect(cues.say(['caught', 'caught', 'missed'])).toBe('Caught 2 sausages. Missed 1 sausage.')
    expect(cues.say(['burnt'])).toBe('Caught 1 burnt sausage.')
    expect(cues.say(['missed', 'missed', 'burnt', 'caught'])).toBe(
      'Caught 1 sausage. Caught 1 burnt sausage. Missed 2 sausages.',
    )
  })
})
