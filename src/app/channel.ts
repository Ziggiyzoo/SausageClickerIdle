// What a live region says: the text, and a number that changes with every message. A region keys its child on the number, so
// the same words twice in a row are two nodes and a screen reader announces both (WCAG 4.1.3). Starting empty is what lets a
// region be mounted before its first message.
export type Channel = {
  readonly text: string
  readonly seq: number
  say(next: string): void
  clear(): void
}

export const createChannel = (): Channel => {
  let text = ''
  let seq = 0
  const clear = () => {
    if (text === '') return
    text = ''
    seq += 1
  }
  const say = (next: string) => {
    if (next === '') return clear()
    text = next
    seq += 1
  }
  return {
    get text() {
      return text
    },
    get seq() {
      return seq
    },
    say,
    clear,
  }
}
