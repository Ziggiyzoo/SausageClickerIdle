import { exponentOf, fromNormalizedParts, MAX_EXPONENT, mantissaOf } from './big.ts'
import type { Big } from './big.ts'

export class BigDecodeError extends Error {
  constructor(reason: string) {
    super(`Cannot decode Big: ${reason}`)
    this.name = 'BigDecodeError'
  }
}

// A normalized mantissa prints at most 17 significant digits; the cap keeps hostile input
// from reaching the parser (ASVS V2.2.1: validate before use).
const MAX_LENGTH = 48

// Mantissa is one digit then an optional fraction; exponent has no leading zero or plus sign.
// Zero is only ever "0e0", so each value has exactly one encoding.
const GRAMMAR = /^(-?[1-9](?:\.\d+)?|0)e(-?[1-9]\d*|0)$/

// Never use toString() for saves: it rounds. Number-to-string is shortest round-trip, so the
// mantissa survives exactly.
export function encodeBig(x: Big): string {
  const mantissa = mantissaOf(x)
  if (!Number.isFinite(mantissa) || !Number.isFinite(exponentOf(x))) {
    throw new RangeError('encodeBig: value is not finite')
  }
  if (Math.abs(exponentOf(x)) > MAX_EXPONENT) throw new RangeError('encodeBig: exponent out of range')
  if (mantissa === 0) return '0e0'
  return `${mantissa}e${exponentOf(x)}`
}

export function decodeBig(text: string): Big {
  if (typeof text !== 'string') throw new BigDecodeError('not a string')
  if (text.length > MAX_LENGTH) throw new BigDecodeError('too long')
  const match = GRAMMAR.exec(text)
  if (match === null) throw new BigDecodeError('malformed')
  const mantissa = Number(match[1])
  // One encoding per value: reject trailing zeros ("1.0e2") and digits beyond double precision.
  if (String(mantissa) !== match[1]) throw new BigDecodeError('not canonical')
  const exponent = Number(match[2])
  if (!Number.isFinite(mantissa) || !Number.isFinite(exponent)) throw new BigDecodeError('not finite')
  if (mantissa === 0) {
    if (exponent !== 0) throw new BigDecodeError('malformed zero')
    return fromNormalizedParts(0, 0)
  }
  if (Math.abs(mantissa) >= 10) throw new BigDecodeError('mantissa not normalized')
  if (Math.abs(exponent) > MAX_EXPONENT) throw new BigDecodeError('exponent out of range')
  return fromNormalizedParts(mantissa, exponent)
}
