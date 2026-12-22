// The one place the CI balance run's arguments are spelled out. scripts/integration.mjs runs it,
// the golden report test builds its regenerate command from it, and a test checks that
// docs/standards/testing.md quotes it, so the three cannot drift apart.
export const CI_SIM = { phase: '1', profiles: 'idle,active,baseline,activeHeld', seeds: '1-5' }

// `md` is optional: the golden report is JSON only.
export const ciSimArgs = ({ out, md }) => [
  'src/sim/cli.ts',
  'run',
  '--phase',
  CI_SIM.phase,
  '--profile',
  CI_SIM.profiles,
  '--seeds',
  CI_SIM.seeds,
  '--out',
  out,
  ...(md === undefined ? [] : ['--md', md]),
]

// The nightly tier of test-design-qa.md: the offline profiles, which have no pass range in Phase 1 (D22) and are not part
// of the per-PR `integration` run. There is no scheduled workflow yet; the owner adds one that runs `npm run sim:nightly`
// (Story 6.6, owner decision OD2).
export const NIGHTLY_SIM = { phase: '1', profiles: 'mixed,longAbsence', seeds: '1-5' }

export const nightlySimArgs = ({ out, md }) => [
  'src/sim/cli.ts',
  'run',
  '--phase',
  NIGHTLY_SIM.phase,
  '--profile',
  NIGHTLY_SIM.profiles,
  '--seeds',
  NIGHTLY_SIM.seeds,
  '--out',
  out,
  ...(md === undefined ? [] : ['--md', md]),
]
