import * as fc from 'fast-check'
import { crc32 as nodeCrc32 } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { crc32Hex } from './crc32.ts'

// Node's zlib is an independent oracle for the checksum the envelope carries.
const oracle = (text: string): string => nodeCrc32(Buffer.from(text, 'utf8')).toString(16).padStart(8, '0')

describe('crc32Hex', () => {
  it('matches the standard check value for "123456789"', () => {
    expect(crc32Hex('123456789')).toBe('cbf43926')
  })

  it('is 00000000 for the empty string', () => {
    expect(crc32Hex('')).toBe('00000000')
  })

  it('always gives eight lowercase hex digits', () => {
    expect(crc32Hex('a')).toMatch(/^[0-9a-f]{8}$/)
    expect(crc32Hex('\u0000')).toMatch(/^[0-9a-f]{8}$/)
  })

  it('checksums the UTF-8 bytes, so non-ASCII text agrees with the oracle', () => {
    for (const text of ['é', 'sausage \u{1f32d}', '\u0000\u007f\u0080߿ࠀ￿']) {
      expect(crc32Hex(text), text).toBe(oracle(text))
    }
  })

  it('agrees with the oracle on any string (property)', async () => {
    await fc.assert(
      fc.property(fc.string({ unit: 'binary', maxLength: 300 }), (text) => {
        // Lone surrogates encode as U+FFFD in both, so the comparison holds for them too.
        expect(crc32Hex(text)).toBe(oracle(text))
      }),
      { numRuns: 300 },
    )
  })
})
