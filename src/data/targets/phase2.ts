import type { BalanceConfig, GameConfig } from '../../core/config/index.ts'
import type { Bounds, StageDef, StageKind, Target } from './phase1.ts'

type LaterStage =
  'firstDimension' | 'twistStallRatio' | 'dim2Region1Ratio' | 'regressionDimensionComplete' | 'regressionEndIncome'

export type ExpectedStage = Omit<StageDef, 'kind'> & {
  readonly kind: StageKind | LaterStage
  readonly id?: string
}

export const profileGroups: Readonly<Record<string, string>> = {
  idle: 'idle',
  active: 'active',
  baseline: 'active',
  activeHeld: 'held',
  mixed: 'mixed',
  longAbsence: 'longAbsence',
  longRun: 'longRun',
}

const pacingGroups = ['idle', 'active']
const nightlyGroups = ['mixed', 'longAbsence']
const live = { requiredAtPhase1Exit: true, failsIfAbsent: true } as const
const later = { requiredAtPhase1Exit: true } as const
const laterStages: readonly ExpectedStage[] = [
  { kind: 'firstDimension', description: 'Wall-clock time to the Ascend unlock', groups: ['mixed'], ...later },
  { kind: 'twistStallRatio', description: 'Dimension 2 location stall ratio by twist', groups: ['active'], ...later },
  { kind: 'dim2Region1Ratio', description: 'Dimension 2 region 1 time ratio by twist', groups: ['active'], ...later },
  {
    kind: 'regressionDimensionComplete',
    description: 'Game-clock time to the Ascend unlock',
    groups: nightlyGroups,
    ...later,
  },
  {
    kind: 'regressionEndIncome',
    description: 'Pre-event income at the Ascend unlock',
    groups: nightlyGroups,
    ...later,
  },
  { kind: 'milestone1000', description: 'Level 1000 milestone', requiredAtPhase1Exit: false },
]

export const stageDefsFor = (config: GameConfig): readonly ExpectedStage[] => {
  const stages: ExpectedStage[] = []
  for (const [index, region] of config.regions.entries()) {
    if (index === 0 || index >= config.dimensionUnlockRegion) continue
    const id = String(index + 1)
    for (const location of region.locations.keys()) {
      const locationId = `${id}.${location + 1}`
      stages.push({ kind: 'location', id: locationId, description: `Location ${locationId} won`, ...live })
    }
    stages.push({ kind: 'region', id, description: `Region ${id} completed`, ...live })
    if (region.locations.length > 2)
      stages.push({ kind: 'dividend', id, description: `Region ${id} dividend window`, groups: pacingGroups, ...live })
  }
  return [...stages, ...laterStages]
}

const pacingBounds = (bounds: Bounds) => ({ idle: bounds, active: bounds })

export const targetsFor = (balance: BalanceConfig): readonly Target[] => [
  {
    id: 'stall-ratio',
    description: 'Each location and region duration in regions 2 and 3 over the preceding stage of its kind',
    unit: 'ratio',
    type: 'ratioLimit',
    measure: 'stallRatio',
    stage: null,
    profiles: pacingBounds({ max: balance.STALL_RATIO }),
  },
  {
    id: 'location-attainable',
    description: 'Arrival-to-win time in every location of regions 2 and 3',
    unit: 's',
    type: 'range',
    measure: 'locationArrivalToWin',
    stage: 'location',
    profiles: { idle: { max: balance.LOCATION_MAX_SECONDS } },
  },
  {
    id: 'dividend-band',
    description: 'Share of pre-event income from dividends in the middle locations of each of regions 2 and 3',
    unit: 'fraction',
    type: 'band',
    measure: 'dividendShare',
    stage: 'dividend',
    profiles: pacingBounds({ min: 0.1, max: 0.4 }),
  },
  {
    id: 'no-stall',
    description: 'The run finishes within --max-sim-days',
    unit: 'n/a',
    type: 'check',
    measure: 'noStall',
    stage: null,
    profiles: { idle: {}, active: {}, held: {}, mixed: {}, longAbsence: {}, longRun: {} },
  },
]
