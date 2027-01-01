// Story 6.6 (deferred from 6.1): the settle moves `arrivedAt` and `win.heldSince` back while `time` stays put, so a
// harness that reads either as a real timestamp skews. The recorder keeps a wall clock (play plus time away) instead.
import { describe, expect, it } from 'vitest'
import { createCore, restoreRng } from '../core/index.ts'
import type { GameState } from '../core/index.ts'
import { config } from '../data/index.ts'
import { createDriver } from './driver.ts'
import { PROFILES } from './profiles.ts'
import type { Profile } from './profiles.ts'
import { createRecorder } from './recorder.ts'

const core = createCore(config)
const earning = (patch: Partial<GameState> = {}): GameState => {
  const s = core.initialState(1)
  return { ...s, owned: { 'bun-tray': 30 }, revision: s.revision + 1, ...patch }
}
const conquered = (location: number) => ({
  region: 0,
  location,
  peakShare: 0.96,
  secondsHeld: 0,
  dominance: 0,
  startDividendPct: 0.05,
  dominanceBonus: 0,
})

describe('the recorder on the wall clock', () => {
  it('dates a win and times arrival to win on the wall clock, though the settle moved both timestamps', () => {
    const start = earning({ time: 100 })
    const live = { state: start }
    const rec = createRecorder(core, live, 0)
    rec.track()
    live.state = core.settleOffline(start, 1000).state
    rec.noteAway(1000)
    // Game seconds, not shifted ones: arrivedAt is now -100 and a win made at 150 of play is held since 150.
    live.state = { ...live.state, time: 150, win: { heldSince: 150, peakShare: 0.9 } }
    rec.track()
    const stage = rec.stages.find((s) => s.kind === 'location')!
    expect(stage.reachedAtSec).toBe(1150)
    expect(stage.durationSec).toBe(1150)
  })

  const finalLocation = core.config.regions[0]!.locations.length - 1
  const completePhase1 = (state: GameState): GameState => ({
    ...state,
    location: finalLocation,
    time: 150,
    win: { heldSince: 150, peakShare: 0.9 },
    conquered: [conquered(finalLocation)],
    endOfSlice: false,
  })

  it('dates the region stage, the first purchase and the income curve on it, and keeps the game clock too', () => {
    const live = { state: earning({ time: 100 }) }
    const rec = createRecorder(core, live, 0)
    rec.noteAway(1000)
    rec.notePurchase('bun-tray')
    live.state = completePhase1(live.state)
    rec.track()
    rec.noteIncomeCurve()
    expect(rec.stages.find((s) => s.kind === 'firstPurchase')!.reachedAtSec).toBe(1100)
    const region = rec.stages.find((s) => s.kind === 'region')!
    expect(region.reachedAtSec).toBe(1150)
    expect(region.durationSec).toBe(1150)
    expect(rec.regionPlaySeconds()).toBe(150)
    expect(rec.stages.find((s) => s.kind === 'incomeCurve')!.reachedAtSec).toBe(1150)
  })

  it('is the game clock when there was no absence', () => {
    const live = { state: earning({ time: 100 }) }
    const rec = createRecorder(core, live, 0)
    live.state = completePhase1(live.state)
    rec.track()
    expect(rec.stages.find((s) => s.kind === 'region')!.reachedAtSec).toBe(150)
    expect(rec.regionPlaySeconds()).toBe(150)
  })

  it('counts play and the wall time of the region from the start of the run, not from time 0', () => {
    const live = { state: earning({ time: 100 }) }
    const rec = createRecorder(core, live, 100)
    rec.noteAway(1000)
    live.state = completePhase1(live.state)
    rec.track()
    expect(rec.regionPlaySeconds()).toBe(50)
    expect(rec.stages.find((s) => s.kind === 'region')!.durationSec).toBe(1050)
  })

  it('has no region time before the region is complete', () => {
    expect(createRecorder(core, { state: earning() }, 0).regionPlaySeconds()).toBeNull()
  })

  it('ignores a slice flag on a win before the final location when recording region completion', () => {
    const live = {
      state: earning({
        time: 150,
        win: { heldSince: 150, peakShare: 0.9 },
        conquered: [conquered(0)],
        endOfSlice: true,
      }),
    }
    const rec = createRecorder(core, live, 0)
    rec.track()
    expect(rec.regionPlaySeconds()).toBeNull()
    expect(rec.stages.filter((s) => s.kind === 'region')).toEqual([])
  })

  it('measures the dividend window from the wall time of arrival, whatever the settle did to arrivedAt', () => {
    const at = (time: number, location: number, arrivedAt: number): GameState =>
      earning({
        time,
        location,
        arrivedAt,
        conquered: Array.from({ length: location }, (_, i) => conquered(i)),
        revision: time + location,
      })
    const live = { state: at(0, 0, 0) }
    const rec = createRecorder(core, live, 0)
    rec.track()
    live.state = at(150, 1, 150)
    rec.track()
    rec.noteAway(1000)
    live.state = at(250, 2, 250)
    rec.track()
    rec.noteAway(2000)
    live.state = at(300, 3, 300)
    rec.track()
    const stage = rec.stages.find((s) => s.kind === 'dividend')!
    expect(stage.reachedAtSec).toBe(3300)
    expect(stage.durationSec).toBe(3300 - 150)
  })
})

describe('the recorder dating an arrival that follows an absence', () => {
  const at = (time: number, location: number, extra: Partial<GameState> = {}): GameState =>
    earning({
      time,
      location,
      arrivedAt: time,
      conquered: Array.from({ length: location }, (_, i) => conquered(i)),
      revision: time + location,
      ...extra,
    })

  it('times a win from the wall time the player arrived, not the game time', () => {
    const live = { state: at(0, 0) }
    const rec = createRecorder(core, live, 0)
    rec.track()
    rec.noteAway(1000)
    live.state = at(150, 1)
    rec.track()
    live.state = { ...at(200, 1), win: { heldSince: 200, peakShare: 0.9 } }
    rec.track()
    const stage = rec.stages.find((s) => s.kind === 'location' && s.id === '1.2')!
    expect(stage.reachedAtSec).toBe(1200)
    expect(stage.durationSec).toBe(50)
  })

  it('measures the dividend window from the wall time of an arrival made after an absence', () => {
    const live = { state: at(0, 0) }
    const rec = createRecorder(core, live, 0)
    rec.track()
    rec.noteAway(1000)
    live.state = at(150, 1)
    rec.track()
    live.state = at(250, 2)
    rec.track()
    live.state = at(300, 3)
    rec.track()
    const stage = rec.stages.find((s) => s.kind === 'dividend')!
    expect(stage.reachedAtSec).toBe(1300)
    expect(stage.durationSec).toBe(1300 - 1150)
  })
})

describe('the driver and held time after an absence', () => {
  const driverAt = (state: GameState, absence: NonNullable<Profile['absence']>, delay: number) => {
    const live = { state }
    const profile = { ...PROFILES.active!, absence }
    const recorder = createRecorder(core, live, 0)
    return { live, driver: createDriver(core, live, restoreRng(state.rng), profile, recorder, delay) }
  }
  const won = earning({ time: 100, win: { heldSince: 100, peakShare: 0.9 } })

  it('counts the credited seconds as time held, so Move on is due at once after a long absence (A-6)', () => {
    const { live, driver } = driverAt(won, { sessionSeconds: 0, awaySeconds: 3600, repeat: false }, 600)
    expect(driver.moveOnAt()).toBe(700)
    expect(driver.takeAbsence()).toBeNull()
    expect(live.state.win!.heldSince).toBe(100 - 3600)
    expect(driver.moveOnAt()!).toBeLessThanOrEqual(live.state.time)
  })

  it('brings the game back into view after the absence, so events run in the next session', () => {
    const { live, driver } = driverAt(
      { ...won, attention: true },
      { sessionSeconds: 0, awaySeconds: 3600, repeat: false },
      600,
    )
    expect(driver.takeAbsence()).toBeNull()
    expect(live.state.attention).toBe(true)
  })

  it('still waits out what a short absence left of the delay', () => {
    const { live, driver } = driverAt(won, { sessionSeconds: 0, awaySeconds: 100, repeat: false }, 600)
    expect(driver.takeAbsence()).toBeNull()
    expect(driver.moveOnAt()).toBe(600)
    expect(live.state.time).toBe(100)
  })
})
