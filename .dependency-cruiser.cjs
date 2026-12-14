// Architecture 5.1 as a second check beside ESLint's no-restricted-imports.
const forbid = (from, ...to) => ({
  name: `${from}-must-not-import-${to.join('-or-')}`,
  severity: 'error',
  comment: `src/${from} must not import ${to.join(', ')} (architecture 5.1).`,
  from: { path: `^src/${from}/` },
  to: { path: `^src/(${to.join('|')})/` },
})

const MODULES = ['app', 'core', 'data', 'debug', 'minigames', 'platform', 'runtime', 'sim', 'ui']

module.exports = {
  forbidden: [
    forbid('core', ...MODULES.filter((m) => m !== 'core')),
    forbid('data', ...MODULES.filter((m) => m !== 'data' && m !== 'core')),
    {
      name: 'data-may-import-core-config-only',
      severity: 'error',
      from: { path: '^src/data/' },
      to: { path: '^src/core/', pathNot: '^src/core/config/' },
    },
    forbid('runtime', 'ui', 'platform'),
    forbid('minigames', 'ui', 'platform'),
    forbid('sim', 'ui', 'runtime', 'debug'),
    forbid('platform', 'ui', 'runtime'),
    forbid('ui', 'platform'),
    {
      name: 'big-libraries-only-in-core-big',
      severity: 'error',
      comment: 'Only src/core/big may import the big-number libraries (architecture 4.2).',
      from: { pathNot: '^src/core/big/' },
      to: { path: '(^|/)node_modules/break_(infinity|eternity)\\.js/' },
    },
    { name: 'no-circular', severity: 'error', from: {}, to: { circular: true } },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: { extensions: ['.ts', '.tsx', '.js', '.mjs', '.cjs', '.json'] },
  },
}
