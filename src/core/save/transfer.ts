import { SaveError } from './error.ts'

// The export text of architecture 9.4: `SC1:` plus base64url of the UTF-8 envelope JSON. `SC1` is the version of this
// wrapper, independent of `schemaVersion`. Written by hand because core may use no browser or Node API for it (`btoa` and
// `Buffer` are not in every runtime core must run in), and strict because a pasted code is untrusted input (ASVS 2.2.1).
export const EXPORT_PREFIX = 'SC1:'

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
const INDEX = new Map([...ALPHABET].map((c, i) => [c, i]))

export const toBase64Url = (bytes: Uint8Array): string => {
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0)
    out += ALPHABET[(n >> 18) & 63]! + ALPHABET[(n >> 12) & 63]!
    if (i + 1 < bytes.length) out += ALPHABET[(n >> 6) & 63]!
    if (i + 2 < bytes.length) out += ALPHABET[n & 63]!
  }
  return out
}

// Null for anything that is not canonical base64url without padding: a character outside the alphabet (`+`, `/` and `=`
// included), a length no byte string has, or leftover bits that are not zero.
export const fromBase64Url = (text: string): Uint8Array | null => {
  if (text.length % 4 === 1) return null
  const bytes = new Uint8Array(Math.floor((text.length * 3) / 4))
  let acc = 0
  let bits = 0
  let at = 0
  for (const char of text) {
    const value = INDEX.get(char)
    if (value === undefined) return null
    acc = (acc << 6) | value
    bits += 6
    if (bits >= 8) {
      bits -= 8
      bytes[at++] = (acc >> bits) & 255
      acc &= (1 << bits) - 1
    }
  }
  return acc === 0 ? bytes : null
}

const DAMAGED_CODE =
  'This save code is damaged: it has characters a code never holds, or part of it is missing. Copy the whole code again, or export it again from the other game.'

// Zero-width and soft-hyphen characters that a chat or a web page adds to copied text; base64url never holds them.
const INVISIBLE = '\\s\u00ad\u200b-\u200d\u2060\ufeff'
const EDGE = new RegExp(`^[${INVISIBLE}]+|[${INVISIBLE}]+$`, 'g')
const INSIDE = new RegExp(`[${INVISIBLE}]+`, 'g')

// What the player pasted or loaded, as the envelope JSON text `decode` reads. A file holds the JSON itself; a code holds
// it wrapped. The size limit is on the input as given. `decode` checks the unwrapped text again: defense in depth, since a
// code of at most the limit decodes to less, but a file reaches `decode` as it is.
export const unwrapTransfer = (input: unknown, maxChars: number): string => {
  if (typeof input !== 'string') throw new SaveError('unreadable', 'This save is not text.')
  if (input.length > maxChars)
    throw new SaveError(
      'too-large',
      `This save is longer than the limit of ${String(maxChars).replace(/\B(?=(\d{3})+$)/g, ',')} characters.`,
    )
  const text = input.replace(EDGE, '')
  if (text.startsWith('{')) return text
  if (!text.startsWith(EXPORT_PREFIX)) {
    const other = /^SC\d+:/.exec(text)
    if (other !== null) {
      throw new SaveError(
        'format',
        `This code starts with ${other[0]}, which this version of the game does not read. Export it again from a game of the same version.`,
      )
    }
    throw new SaveError(
      'format',
      'This is not a Sausage Clicker save. A save code starts with SC1: and a save file holds text that starts with {.',
    )
  }
  // A code copied from a wrapped line or a chat message may carry line breaks, spaces and invisible characters.
  const bytes = fromBase64Url(text.slice(EXPORT_PREFIX.length).replace(INSIDE, ''))
  if (bytes === null || bytes.length === 0) throw new SaveError('unreadable', DAMAGED_CODE)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    throw new SaveError('unreadable', DAMAGED_CODE)
  }
}
