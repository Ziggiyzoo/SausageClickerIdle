// Entry point for `npm run sim`. Exit codes follow architecture 13.6:
// 0 all targets passed, 1 a target failed, 2 usage error, 3 harness fault.
// Story 3.1 replaces `main` with the real harness and keeps this exit-code contract.

export function main(argv: readonly string[]): { code: number; message: string } {
  const [command, ...flags] = argv
  if (command !== 'run') return { code: 2, message: 'usage: sim run --profile <names> --seeds <range> --phase <n>' }
  const known = new Set(['--profile', '--seeds', '--phase', '--out', '--md', '--summary'])
  const bad = flags.find((f) => f.startsWith('--') && !known.has(f))
  if (bad) return { code: 2, message: `unknown flag ${bad}` }
  // Fail closed: with no harness there is nothing that could have passed.
  return { code: 3, message: 'harness not built yet (Story 3.1); refusing to report a pass' }
}

if (import.meta.main) {
  const { code, message } = main(process.argv.slice(2))
  process.stderr.write(`sim: ${message}\n`)
  process.exit(code)
}
