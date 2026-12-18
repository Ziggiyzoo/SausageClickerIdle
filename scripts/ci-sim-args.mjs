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
