import { crc32 as nodeCrc32 } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { fromNumber } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import { SaveError, createCore } from '../index.ts'
import type { SaveErrorCode } from '../index.ts'
import { MAX_SAVE_CHARS } from './index.ts'
import { fromBase64Url, toBase64Url, unwrapTransfer } from './transfer.ts'

// Story 7.4, AC 1 to 5 at the core: the `SC1:` text, the file text, and the import pipeline up to a loaded state. The
// oracle for the encoding is Node's own base64url, and for the checksum a local copy of the canonical form, so a wrong
// codec in the code under test cannot agree with itself.

type Json = Record<string, unknown>
const META = { gameVersion: '0.1.0', savedAt: 1_765_470_000_000, highWater: 1_765_470_001_000 }
const core = createCore(tinyConfig())
const state = { ...core.initialState(7), cash: fromNumber(1234), owned: { 'bun-tray': 3 } }
const envelopeText = core.save.encode(state, META)

const sorted = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(sorted)
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, x]) => [k, sorted(x)]),
    )
  }
  return value
}
const checksumOf = (payload: unknown): string =>
  `crc32:${nodeCrc32(Buffer.from(JSON.stringify(sorted(payload)), 'utf8'))
    .toString(16)
    .padStart(8, '0')}`
const reseal = (edit: (payload: Json) => void, editEnvelope: (envelope: Json) => void = () => {}): string => {
  const envelope = JSON.parse(envelopeText) as Json
  edit(envelope.payload as Json)
  envelope.checksum = checksumOf(envelope.payload)
  editEnvelope(envelope)
  return JSON.stringify(envelope)
}
const wrap = (json: string): string => `SC1:${Buffer.from(json, 'utf8').toString('base64url')}`

const codeOf = (input: string): SaveErrorCode => {
  try {
    core.save.importText(input)
  } catch (error) {
    if (error instanceof SaveError) return error.code
    throw error
  }
  throw new Error('expected the import to be refused')
}
const messageOf = (input: string): string => {
  try {
    core.save.importText(input)
  } catch (error) {
    return (error as Error).message
  }
  throw new Error('expected the import to be refused')
}

describe('export (AC 1)', () => {
  it('is SC1: followed by the base64url of the envelope JSON', () => {
    const text = core.save.exportText(state, META)
    expect(text).toBe(`SC1:${Buffer.from(envelopeText, 'utf8').toString('base64url')}`)
    expect(text).not.toMatch(/[+/=\s]/)
  })

  it('round-trips through import to the same state and meta', () => {
    const imported = core.save.importText(core.save.exportText(state, META))
    const direct = core.save.decode(envelopeText)
    expect(imported).toEqual(direct)
    expect(imported.meta.savedAt).toBe(META.savedAt)
  })

  it('carries non-ASCII text as UTF-8, not as UTF-16 units', () => {
    const json = '{"\u00e9":"\u{1f32d}"}'
    expect(unwrapTransfer(wrap(json), MAX_SAVE_CHARS)).toBe(json)
  })
})

describe('the codec agrees with Node on every length (AC 1)', () => {
  it('encodes and decodes byte strings of 0 to 64 bytes the way base64url does', () => {
    for (let n = 0; n <= 64; n++) {
      const bytes = Uint8Array.from({ length: n }, (_, i) => (i * 37 + n * 11 + 5) & 255)
      const text = toBase64Url(bytes)
      expect(text, `length ${n}`).toBe(Buffer.from(bytes).toString('base64url'))
      expect(fromBase64Url(text), `length ${n}`).toEqual(bytes)
    }
  })

  it('refuses a non-alphabet character at any position', () => {
    const text = toBase64Url(Uint8Array.from([1, 2, 3, 4, 5, 6, 7]))
    for (let i = 0; i < text.length; i++) {
      for (const bad of ['+', '/', '=', ' ', '.', '\u00e9']) {
        expect(fromBase64Url(text.slice(0, i) + bad + text.slice(i + 1))).toBeNull()
      }
    }
  })
})

describe('import accepts both spellings (AC 1, AC 2)', () => {
  it('reads the SC1 text, the file text, and either with surrounding or inner whitespace', () => {
    const want = core.save.decode(envelopeText)
    expect(core.save.importText(core.save.exportText(state, META))).toEqual(want)
    expect(core.save.importText(envelopeText)).toEqual(want)
    expect(core.save.importText(`\n  ${envelopeText}\r\n`)).toEqual(want)
    const code = core.save.exportText(state, META)
    expect(core.save.importText(`  ${code.slice(0, 40)}\n${code.slice(40)} \n`)).toEqual(want)
  })
})

describe('invalid input is refused with its own typed message (AC 4)', () => {
  it('oversized: text over 1 MiB is refused before it is decoded', () => {
    expect(MAX_SAVE_CHARS).toBe(1_048_576)
    expect(codeOf(`SC1:${'A'.repeat(MAX_SAVE_CHARS)}`)).toBe('too-large')
    expect(codeOf('{'.repeat(MAX_SAVE_CHARS + 1))).toBe('too-large')
    expect(messageOf('{'.repeat(MAX_SAVE_CHARS + 1))).toMatch(/1,048,576/)
  })

  it('oversized: a code whose decoded text would pass the limit is refused on its own length first', () => {
    const code = wrap(JSON.stringify({ pad: 'x'.repeat(MAX_SAVE_CHARS) }))
    expect(code.length).toBeGreaterThan(MAX_SAVE_CHARS)
    expect(codeOf(code)).toBe('too-large')
  })

  it('oversized: the limit is on the input as given, at exactly 1,048,576 characters', () => {
    expect(codeOf(`SC1:${'A'.repeat(MAX_SAVE_CHARS - 4)}`)).not.toBe('too-large')
    expect(codeOf(`SC1:${'A'.repeat(MAX_SAVE_CHARS - 3)}`)).toBe('too-large')
  })

  it('oversized: the decoded text is checked again, which only a file can reach (defense in depth)', () => {
    expect(() => core.save.decode('{'.repeat(MAX_SAVE_CHARS + 1))).toThrow(/1,048,576/)
    expect(() => core.save.decode(' '.repeat(MAX_SAVE_CHARS))).not.toThrow(/1,048,576/)
  })

  it('malformed base64: characters outside the alphabet, padding, a length no text has, and bytes that are not UTF-8', () => {
    for (const bad of [
      'SC1:!!!!',
      'SC1:ab$d',
      'SC1:e30=',
      'SC1:e30+',
      'SC1:e30/',
      'SC1:A',
      'SC1:eyJ4IjoxfQ.',
      'SC1:',
    ]) {
      expect(codeOf(bad), bad).toBe('unreadable')
    }
    const notUtf8 = `SC1:${Buffer.from([0xff, 0xfe, 0xfd, 0xc0, 0x80]).toString('base64url')}`
    expect(codeOf(notUtf8)).toBe('unreadable')
    expect(messageOf('SC1:!!!!')).toMatch(/copied|damaged|code/i)
  })

  it('malformed base64: a code that is not canonical (leftover bits set) is refused, though it would decode to the same bytes', () => {
    // `e30` is `{}` (2 bytes, 4 spare bits zero); `e31` has the same alphabet and length but a spare bit set.
    expect(Buffer.from('e30', 'base64url').toString()).toBe('{}')
    expect(codeOf('SC1:e31')).toBe('unreadable')
    expect(codeOf('SC1:e30')).not.toBe('unreadable')
  })

  it('invalid UTF-8 inside otherwise valid JSON is refused, not repaired into a replacement character', () => {
    const bytes = Buffer.concat([Buffer.from('{"format":"'), Buffer.from([0xff]), Buffer.from('"}')])
    expect(codeOf(`SC1:${bytes.toString('base64url')}`)).toBe('unreadable')
  })

  it('malformed base64: well-formed base64 of text that is not JSON', () => {
    expect(codeOf(wrap('not json {'))).toBe('unreadable')
  })

  it('prototype-pollution keys: __proto__, constructor and prototype anywhere are refused and pollute nothing', () => {
    const top = envelopeText.replace(/^\{/, '{"__proto__":{"polluted":true},')
    const nested = envelopeText.replace('"payload":{', '"payload":{"constructor":{"prototype":{"polluted":true}},')
    const deep = envelopeText.replace('"payload":{', '"payload":{"owned2":{"prototype":1},')
    for (const text of [top, nested, deep]) {
      expect(text).not.toBe(envelopeText)
      expect(codeOf(text)).toBe('invalid')
      expect(codeOf(wrap(text))).toBe('invalid')
    }
    expect(({} as Json).polluted).toBeUndefined()
    expect(messageOf(top)).toMatch(/not allowed/)
  })

  it('a wrong format: another game, another prefix, empty text and a bare value', () => {
    expect(
      codeOf(
        wrap(
          reseal(
            () => {},
            (e) => (e.format = 'other-game'),
          ),
        ),
      ),
    ).toBe('format')
    expect(codeOf(`SC2:${Buffer.from(envelopeText).toString('base64url')}`)).toBe('format')
    expect(messageOf(`SC2:${Buffer.from(envelopeText).toString('base64url')}`)).toMatch(/does not read/)
    expect(codeOf('hello')).toBe('format')
    expect(codeOf('')).toBe('format')
    expect(codeOf('   ')).toBe('format')
    expect(codeOf(wrap('[]'))).toBe('format')
  })

  it('an unknown item ID is refused', () => {
    const text = reseal((p) => (p.owned = { 'no-such-item': 2 }))
    expect(codeOf(wrap(text))).toBe('invalid')
    expect(codeOf(text)).toBe('invalid')
  })

  it('a negative Cash value is refused', () => {
    const negative = reseal((p) => (p.cash = '-5'))
    expect(codeOf(wrap(negative))).toBe('invalid')
    expect(messageOf(wrap(negative))).toMatch(/cash/)
    expect(codeOf(wrap(reseal((p) => (p.cash = 'Infinity'))))).toBe('invalid')
  })

  it('every refusal is a message a player can read: no stack, no library text, a bounded length', () => {
    const inputs = [
      'SC1:!!!!',
      '{"format":"x"',
      wrap(reseal((p) => (p.cash = '-5'))),
      wrap(
        reseal(
          () => {},
          (e) => (e.format = 'other'),
        ),
      ),
    ]
    for (const input of inputs) {
      const message = messageOf(input)
      expect(message).not.toMatch(/\bat .*:\d+:\d+|valibot|SyntaxError|Unexpected token/i)
      expect(message.length).toBeLessThan(400)
    }
  })

  it('refusals state the problem in fixed words: no library wording, no echo of what was received', () => {
    const attack = '<script>alert(1)</script>'
    const inputs = [
      wrap(
        reseal(
          () => {},
          (e) => (e.savedAt = attack),
        ),
      ),
      wrap(
        reseal(
          () => {},
          (e) => (e.extra = attack),
        ),
      ),
      wrap(reseal((p) => (p.cash = '-5'))),
      wrap(reseal((p) => (p.clicks = attack))),
      wrap(reseal((p) => (p[attack] = 1))),
    ]
    for (const input of inputs) {
      const message = messageOf(input)
      expect(message).not.toMatch(/Invalid|Expected|received|script|alert/i)
      expect(message.length).toBeLessThan(200)
    }
    expect(messageOf(inputs[2]!)).toMatch(/cash/)
    const missing = messageOf(wrap(reseal((p) => delete p.clicks)))
    expect(missing).toMatch(/payload\.clicks is missing/)
    const range = messageOf(
      wrap(
        reseal(
          () => {},
          (e) => (e.savedAt = -1),
        ),
      ),
    )
    expect(range).toMatch(/savedAt is outside what this game allows/)
    expect(range).not.toMatch(/-1/)
  })

  it('a code copied with zero-width characters in it still reads', () => {
    const code = core.save.exportText(state, META)
    const want = core.save.decode(envelopeText)
    expect(
      core.save.importText(`${code.slice(0, 20)}\u200b${code.slice(20, 40)}\u00ad\ufeff${code.slice(40)}`),
    ).toEqual(want)
    expect(core.save.importText(`\u200b${code}`)).toEqual(want)
  })

  it('a non-string input is refused, not thrown as a TypeError', () => {
    expect(() => core.save.importText(undefined as unknown as string)).toThrow(SaveError)
    expect(() => core.save.importText(7 as unknown as string)).toThrow(SaveError)
  })
})

describe('gameVersion and configHash are restricted by pattern (deferred entry, ASVS 1.5.2)', () => {
  const withMeta = (field: 'gameVersion' | 'configHash', value: unknown) =>
    JSON.stringify({ ...(JSON.parse(envelopeText) as Json), [field]: value })

  it('refuses markup, spaces, control characters, an empty gameVersion and over-long text', () => {
    for (const bad of [
      '<img src=x onerror=alert(1)>',
      '1.0 beta',
      'a\u0000b',
      '‮1.0',
      '',
      'x'.repeat(65),
      '"><script>',
    ]) {
      expect(codeOf(withMeta('gameVersion', bad)), `gameVersion ${JSON.stringify(bad)}`).toBe('format')
      expect(codeOf(withMeta('configHash', bad === '' ? '<' : bad)), `configHash ${JSON.stringify(bad)}`).toBe('format')
    }
  })

  it('keeps what this build writes: a version like 0.1.0 or 1.2.3-rc.1+build5 and a 16-digit hex hash', () => {
    for (const good of ['0.1.0', '1.2.3-rc.1+build5', 'dev']) {
      const text = core.save.encode(state, { ...META, gameVersion: good })
      expect(core.save.decode(text).meta.gameVersion).toBe(good)
    }
    expect(core.save.decode(envelopeText).meta.configHash).toMatch(/^[0-9a-f]{16}$/)
  })

  it('refuses to write such a value too', () => {
    expect(() => core.save.encode(state, { ...META, gameVersion: '<b>' })).toThrow(SaveError)
  })
})
