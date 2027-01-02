// The integration script and the documented balance commands share these presets.
export const CI_SIM = { phase: '1', profiles: 'idle,active,baseline,activeHeld', seeds: '1-5' }
const CI_PHASE_2_SIM = { phase: '2', profiles: 'idle,active,baseline', seeds: '1-5' }

// `md` is optional: the golden report is JSON only.
const simArgs = ({ phase, profiles, seeds }, { out, md }) => [
  'src/sim/cli.ts',
  'run',
  '--phase',
  phase,
  '--profile',
  profiles,
  '--seeds',
  seeds,
  '--out',
  out,
  ...(md === undefined ? [] : ['--md', md]),
]

export const ciSimArgs = (paths) => simArgs(CI_SIM, paths)
export const ciPhase2SimArgs = (paths) => simArgs(CI_PHASE_2_SIM, paths)

// The nightly tier of test-design-qa.md: the offline profiles, which have no design target in Phase 1 (D22), only
// regression bands (P5), and are not part of the per-PR `integration` run. `.github/workflows/nightly.yaml` runs
// `npm run sim:nightly` on a schedule (Story 6.6, owner decision OD2).
export const NIGHTLY_SIM = { phase: '1', profiles: 'mixed,longAbsence', seeds: '1-5' }

export const nightlySimArgs = (paths) => simArgs(NIGHTLY_SIM, paths)
