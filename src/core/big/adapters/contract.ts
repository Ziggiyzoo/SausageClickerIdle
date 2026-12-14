// Library-neutral surface the contract suite runs against. Each adapter is a thin wrapper;
// the facade itself binds break_infinity.js directly for speed (architecture 4.2).
export interface BigAdapter<T> {
  readonly name: string
  fromParts(mantissa: number, exponent: number): T
  // log10 of the value as a plain number
  log10(x: T): number
  add(a: T, b: T): T
  mul(a: T, b: T): T
  pow(a: T, exponent: number): T
  cmp(a: T, b: T): -1 | 0 | 1
  mantissa(x: T): number
  exponent(x: T): number
  // Round trip through the codec's string form, as the library parses it.
  parse(text: string): T
  format(x: T): string
}
