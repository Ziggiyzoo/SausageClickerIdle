import Imported from 'break_infinity.js'

// Trap: the package is CommonJS (no "type": "module") but ships ESM-style typings, so under
// module nodenext TypeScript types the default import as the module namespace. At runtime
// Node, Vite and Vitest all hand back the class itself. The cast fixes the typing only.
export const Decimal = Imported as unknown as typeof Imported.default
export type Decimal = InstanceType<typeof Decimal>
