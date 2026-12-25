// Story 9.3, AC 7 and WCAG 2.1.1, 2.1.4: each input route maps to GameInput, and a mini-game never sees a DOM event.
import { describe, expect, it } from 'vitest'
import { keyToInput } from './keys.ts'
import { pointToInput } from './pointer.ts'
import { createInputQueue } from './queue.ts'

const on = { characterKeys: true }
const off = { characterKeys: false }
const action = (name: string) => ({ kind: 'action', name })

describe('keyboard to GameInput (Story 9.3, AC 7)', () => {
  it.each([
    [' ', 'primary'],
    ['ArrowLeft', 'left'],
    ['ArrowRight', 'right'],
    ['ArrowUp', 'up'],
    ['ArrowDown', 'down'],
    ['Enter', 'confirm'],
    ['Escape', 'cancel'],
  ])('maps %j to the %s action, with character keys off or on', (key, name) => {
    expect(keyToInput({ key }, off)).toEqual(action(name))
    expect(keyToInput({ key }, on)).toEqual(action(name))
  })

  it.each([
    ['a', 'left'],
    ['d', 'right'],
    ['w', 'up'],
    ['s', 'down'],
    ['A', 'left'],
    ['D', 'right'],
  ])('maps the character key %j to %s only while character keys are on (WCAG 2.1.4)', (key, name) => {
    expect(keyToInput({ key }, on)).toEqual(action(name))
    expect(keyToInput({ key }, off)).toBeNull()
  })

  it('maps digits 1 to 9 to select 0 to 8, only while character keys are on', () => {
    for (let n = 1; n <= 9; n++) {
      expect(keyToInput({ key: String(n) }, on)).toEqual({ kind: 'select', index: n - 1 })
      expect(keyToInput({ key: String(n) }, off)).toBeNull()
    }
    expect(keyToInput({ key: '0' }, on)).toBeNull()
  })

  it('ignores a key with Ctrl, Alt or Meta, and any other key', () => {
    for (const mod of ['ctrlKey', 'altKey', 'metaKey'])
      expect(keyToInput({ key: 'ArrowLeft', [mod]: true }, on)).toBeNull()
    for (const key of ['Tab', 'Shift', 'F5', 'q', '', 'Dead']) expect(keyToInput({ key }, on)).toBeNull()
  })
})

describe('pointer to GameInput (Story 9.3, AC 7)', () => {
  const rect = { left: 100, top: 50, width: 200, height: 100 }

  it('normalises a press inside the play area to 0..1', () => {
    expect(pointToInput(100, 50, rect)).toEqual({ kind: 'point', x: 0, y: 0 })
    expect(pointToInput(300, 150, rect)).toEqual({ kind: 'point', x: 1, y: 1 })
    expect(pointToInput(200, 75, rect)).toEqual({ kind: 'point', x: 0.5, y: 0.25 })
  })

  it('gives nothing for a press outside the area, a zero-size area or a bad number', () => {
    expect(pointToInput(99, 100, rect)).toBeNull()
    expect(pointToInput(200, 151, rect)).toBeNull()
    expect(pointToInput(1, 1, { left: 0, top: 0, width: 0, height: 10 })).toBeNull()
    expect(pointToInput(Number.NaN, 60, rect)).toBeNull()
  })
})

describe('the input queue (Story 9.3, AC 7)', () => {
  it('drains in order and then is empty', () => {
    const q = createInputQueue()
    q.push(action('left') as never)
    q.push(action('right') as never)
    expect(q.drain()).toEqual([action('left'), action('right')])
    expect(q.drain()).toEqual([])
  })

  it('drops input past its limit, so a held key cannot grow it', () => {
    const q = createInputQueue(3)
    for (let i = 0; i < 10; i++) q.push(action('primary') as never)
    expect(q.drain()).toHaveLength(3)
  })
})
