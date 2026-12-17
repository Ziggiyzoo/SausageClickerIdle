import { fromString, isFinite } from '../core/big/index.ts'
import type { Big } from '../core/big/index.ts'

// Decimal text only: Number() would also accept 0x10, 0b11 and the empty string (as 0).
const DECIMAL = /^[+-]?(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?$/i

// badInput: the browser's number field reported text it could not read (its value is then '').
export const parseNumber = (text: string, what: string, badInput = false): number => {
  if (badInput) throw new RangeError(`${what} is not a valid number`)
  const trimmed = text.trim()
  if (trimmed === '') throw new RangeError(`enter ${what}`)
  if (!DECIMAL.test(trimmed)) throw new RangeError(`${what} is not a valid number`)
  return Number(trimmed)
}

// The exponent is capped at 6 digits: a longer one is a typo, and 1e1000000 is past any real game.
export const parseCash = (text: string): Big => {
  const trimmed = text.trim()
  if (!/^(\d+(\.\d+)?|\.\d+)(e\+?\d{1,6})?$/i.test(trimmed)) throw new RangeError('enter a number such as 5000 or 1e9')
  const amount = fromString(trimmed)
  if (!isFinite(amount)) throw new RangeError('that amount is too large')
  return amount
}
