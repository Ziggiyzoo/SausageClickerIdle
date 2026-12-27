// Story 10.6, AC 3: a message channel is the text a live region holds and a sequence number that changes with every message,
// so an identical consecutive message is a new message (WCAG 4.1.3).
import { describe, expect, it } from 'vitest'
import { createChannel } from './channel.ts'

describe('the message channel (Story 10.6, AC 3)', () => {
  it('starts empty, so a region mounted from it is empty before its first message', () => {
    const channel = createChannel()
    expect(channel.text).toBe('')
    expect(channel.seq).toBe(0)
  })

  it('says a message and counts it', () => {
    const channel = createChannel()
    channel.say('Not enough Cash to buy Bun Tray.')
    expect(channel.text).toBe('Not enough Cash to buy Bun Tray.')
    expect(channel.seq).toBe(1)
  })

  it('counts an identical consecutive message again, so it is announced again', () => {
    const channel = createChannel()
    channel.say('Same.')
    const first = channel.seq
    channel.say('Same.')
    expect(channel.text).toBe('Same.')
    expect(channel.seq).toBeGreaterThan(first)
  })

  it('clears to empty, and clearing an empty channel changes nothing', () => {
    const channel = createChannel()
    channel.say('Hello.')
    channel.clear()
    expect(channel.text).toBe('')
    const seq = channel.seq
    channel.clear()
    expect(channel.seq).toBe(seq)
  })

  it('an empty message is a clear', () => {
    const channel = createChannel()
    channel.say('Hello.')
    channel.say('')
    expect(channel.text).toBe('')
  })
})
