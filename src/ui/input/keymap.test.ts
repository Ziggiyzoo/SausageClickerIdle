// Story 10.4, AC 1 and 5 (WCAG 2.1.1, 2.1.4): the shell's key map is one table, and each key in it means one command.
import { describe, expect, it } from 'vitest'
import { KEYMAP, commandForKey } from './keymap.ts'

const on = { shortcuts: true }
const off = { shortcuts: false }

describe('the key table', () => {
  it('is one table with a row each for activate, buy and cycle, and every key appears once', () => {
    expect(KEYMAP.map((row) => row.command(row.keys[0]!).kind)).toEqual(['activate', 'buy', 'cycleBuyAmount'])
    const keys = KEYMAP.flatMap((row) => row.keys)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('marks Space and Enter as always on, and the digits and B as shortcuts (WCAG 2.1.4)', () => {
    const shortcut = (key: string) => KEYMAP.find((row) => row.keys.includes(key))!.shortcut
    expect(shortcut(' ')).toBe(false)
    expect(shortcut('Enter')).toBe(false)
    for (const key of ['1', '9', 'b', 'B']) expect(shortcut(key)).toBe(true)
  })
})

describe('commandForKey', () => {
  it.each([' ', 'Enter'])('maps %j to activate, with shortcuts on or off', (key) => {
    expect(commandForKey({ key }, on)).toEqual({ kind: 'activate' })
    expect(commandForKey({ key }, off)).toEqual({ kind: 'activate' })
  })

  it('maps the digits 1 to 9 to buy 0 to 8, only with shortcuts on', () => {
    for (let n = 1; n <= 9; n++) {
      expect(commandForKey({ key: String(n) }, on)).toEqual({ kind: 'buy', index: n - 1 })
      expect(commandForKey({ key: String(n) }, off)).toBeNull()
    }
  })

  it('maps b and B to cycle the buy amount, only with shortcuts on', () => {
    for (const key of ['b', 'B']) {
      expect(commandForKey({ key }, on)).toEqual({ kind: 'cycleBuyAmount' })
      expect(commandForKey({ key }, off)).toBeNull()
    }
  })

  it('gives nothing for any other key', () => {
    for (const key of ['0', '10', 'a', 'q', 'Tab', 'Escape', 'ArrowLeft', 'Shift', '', 'Dead', '!', 'bb'])
      expect(commandForKey({ key }, on)).toBeNull()
  })

  it('gives nothing with Ctrl, Alt or Meta held, so a browser or system chord is left alone', () => {
    for (const mod of ['ctrlKey', 'altKey', 'metaKey'])
      for (const key of ['1', 'b', 'Enter']) expect(commandForKey({ key, [mod]: true }, on)).toBeNull()
  })

  it('gives nothing for the repeat of a held shortcut, but still activates on a repeat (the core caps clicks)', () => {
    expect(commandForKey({ key: '1', repeat: true }, on)).toBeNull()
    expect(commandForKey({ key: 'b', repeat: true }, on)).toBeNull()
    expect(commandForKey({ key: 'Enter', repeat: true }, on)).toEqual({ kind: 'activate' })
  })
})
