// Story 9.3, AC 4, 6, 7 and WCAG 2.1.1, 2.2.1, 4.1.3: the host component as a plain component (the controller owns the
// state). Playwright (tests/e2e/minigames.spec.ts) checks it in a real browser.
import { h } from 'preact'
import type { ComponentChildren, VNode } from 'preact'
import { describe, expect, it, vi } from 'vitest'
import { App } from './App.tsx'
import { balance } from '../data/balance.ts'
import { createSausageCatch, sausageCatchParams } from '../minigames/sausage-catch/game.ts'
import type { CatchState } from '../minigames/sausage-catch/game.ts'
import { MiniGameHost } from './MiniGameHost.tsx'
import { SausageCatchView } from './SausageCatchView.tsx'
import type { MiniGameHostProps } from './MiniGameHost.tsx'

type Tree = { type: string; props: Record<string, unknown>; children: Tree[] } | string
type El = Exclude<Tree, string>

const expand = (node: ComponentChildren): Tree[] => {
  if (node === null || node === undefined || typeof node === 'boolean') return []
  if (Array.isArray(node)) return node.flatMap(expand)
  if (typeof node === 'string' || typeof node === 'number') return [String(node)]
  const vnode = node as VNode<Record<string, unknown>>
  if (typeof vnode.type === 'function') {
    const render = vnode.type as (props: Record<string, unknown>) => ComponentChildren
    return expand(render(vnode.props))
  }
  const { children, ...props } = vnode.props
  return [{ type: String(vnode.type), props, children: expand(children as ComponentChildren) }]
}
const text = (trees: Tree[]): string =>
  trees
    .map((t) => (typeof t === 'string' ? t : ` ${text(t.children)} `))
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
const all = (trees: Tree[]): El[] => trees.flatMap((t) => (typeof t === 'string' ? [] : [t, ...all(t.children)]))
const buttons = (trees: Tree[]) => all(trees).filter((e) => e.type === 'button')
const named = (trees: Tree[]) => buttons(trees).map((b) => text(b.children))
const labeled = (trees: Tree[], label: string) => all(trees).find((e) => e.props['aria-label'] === label)

const props = (patch: Partial<MiniGameHostProps> = {}): MiniGameHostProps => ({
  gameId: 'tap-test',
  name: 'Tap test',
  hint: { primary: 'Tap as fast as you can.', keys: 'Space or Enter taps.' },
  status: 'playing',
  announcement: '',
  announcementSeq: 0,
  score: 3,
  secondsLeft: 12,
  gameState: {},
  characterKeys: true,
  result: null,
  onInput: () => {},
  onResume: () => {},
  onClose: () => {},
  ...patch,
})
const render = (p: MiniGameHostProps) => expand(h(MiniGameHost, p))

describe('the mini-game host component (Story 9.3)', () => {
  it('is a labeled region with the name and both hint lines as text', () => {
    const tree = render(props())
    expect(labeled(tree, 'Mini-game')?.type).toBe('section')
    expect(text(tree)).toContain('Tap test')
    expect(text(tree)).toContain('Tap as fast as you can.')
    expect(text(tree)).toContain('Space or Enter taps.')
  })

  it("has no live region of its own: the always-mounted one is the App's, so its first message is a change (Story 10.6, AC 3)", () => {
    const tree = render(props({ announcement: 'Paused. Choose Resume to carry on.' }))
    expect(all(tree).some((e) => e.props.role === 'status' || e.props['aria-live'] !== undefined)).toBe(false)
  })

  it('is announced through a role="status" region the App keeps mounted before a session and after it (Story 10.6, AC 3)', () => {
    const regionOf = (miniGame?: MiniGameHostProps) =>
      all(
        expand(
          h(App, {
            game: undefined,
            problems: { unexpected: false, saveFailing: false, onDismiss: () => {} },
            miniGame,
          }),
        ),
      ).find((e) => e.props['data-region'] === 'mini-game')
    expect(text(regionOf(undefined)!.children)).toBe('')
    expect(text(regionOf(props({ announcement: 'Tap test started.', announcementSeq: 1 }))!.children)).toBe(
      'Tap test started.',
    )
    expect(regionOf(undefined)!.props.role).toBe('status')
  })

  it('shows the score and the time left as plain text, not in a live region', () => {
    const tree = render(props())
    expect(text(tree)).toContain('Score: 3')
    expect(text(tree)).toContain('Time left: 12 seconds')
    // The App's region holds only the announcement: a score that ticks is never written into it.
    const shell = expand(
      h(App, {
        game: undefined,
        problems: { unexpected: false, saveFailing: false, onDismiss: () => {} },
        miniGame: props(),
      }),
    )
    const region = all(shell).find((e) => e.props['data-region'] === 'mini-game')!
    expect(text(region.children)).not.toMatch(/Score|Time left/)
    expect(text(shell)).toContain('Score: 3')
  })
})

describe('input from the play area (Story 9.3, AC 7)', () => {
  it('is a focusable group that stops the page scrolling under a touch', () => {
    const area = labeled(render(props()), 'Play area: Tap test')!
    expect(area.props.tabIndex).toBe(0)
    expect(area.props.role).toBe('group')
    expect((area.props.style as { touchAction: string }).touchAction).toBe('none')
  })

  it('turns a key into GameInput and stops its default, and leaves other keys alone', () => {
    const onInput = vi.fn()
    const area = labeled(render(props({ onInput })), 'Play area: Tap test')!
    const keydown = area.props.onKeyDown as (e: unknown) => void
    const handled = { key: ' ', preventDefault: vi.fn() }
    keydown(handled)
    expect(onInput).toHaveBeenCalledWith({ kind: 'action', name: 'primary' })
    expect(handled.preventDefault).toHaveBeenCalled()
    const tab = { key: 'Tab', preventDefault: vi.fn() }
    keydown(tab)
    expect(onInput).toHaveBeenCalledOnce()
    expect(tab.preventDefault).not.toHaveBeenCalled()
  })

  it('honors the character-keys setting for letters and digits', () => {
    const onInput = vi.fn()
    const area = labeled(render(props({ onInput, characterKeys: false })), 'Play area: Tap test')!
    const keydown = area.props.onKeyDown as (e: unknown) => void
    keydown({ key: 'a', preventDefault: vi.fn() })
    keydown({ key: '1', preventDefault: vi.fn() })
    expect(onInput).not.toHaveBeenCalled()
    keydown({ key: 'ArrowLeft', preventDefault: vi.fn() })
    expect(onInput).toHaveBeenCalledWith({ kind: 'action', name: 'left' })
  })

  it('turns a pointer press into a point inside the area', () => {
    const onInput = vi.fn()
    const area = labeled(render(props({ onInput })), 'Play area: Tap test')!
    const press = area.props.onPointerDown as (e: unknown) => void
    const setPointerCapture = vi.fn()
    press({
      button: 0,
      isPrimary: true,
      pointerId: 7,
      clientX: 150,
      clientY: 75,
      currentTarget: {
        setPointerCapture,
        getBoundingClientRect: () => ({ left: 100, top: 50, width: 100, height: 50 }),
      },
    })
    expect(onInput).toHaveBeenCalledWith({ kind: 'point', x: 0.5, y: 0.5 })
    expect(setPointerCapture).toHaveBeenCalledWith(7)
  })

  it('ignores a right-click and a second finger', () => {
    const onInput = vi.fn()
    const area = labeled(render(props({ onInput })), 'Play area: Tap test')!
    const press = area.props.onPointerDown as (e: unknown) => void
    const rect = () => ({ left: 0, top: 0, width: 100, height: 100 })
    const setPointerCapture = vi.fn()
    const target = { getBoundingClientRect: rect, setPointerCapture }
    press({ button: 2, isPrimary: true, clientX: 5, clientY: 5, currentTarget: target })
    press({ button: 0, isPrimary: false, clientX: 5, clientY: 5, currentTarget: target })
    expect(setPointerCapture).not.toHaveBeenCalled()
    expect(onInput).not.toHaveBeenCalled()
  })

  it('has native on-screen buttons for Left, Right and Action that send the matching action', () => {
    const onInput = vi.fn()
    const tree = render(props({ onInput }))
    expect(named(tree)).toEqual(expect.arrayContaining(['Left', 'Right', 'Action']))
    for (const [label, name] of [
      ['Left', 'left'],
      ['Right', 'right'],
      ['Action', 'primary'],
    ] as const) {
      const button = buttons(tree).find((b) => text(b.children) === label)!
      ;(button.props.onClick as (e: unknown) => void)({ detail: 0, currentTarget: { closest: () => null } })
      expect(onInput).toHaveBeenLastCalledWith({ kind: 'action', name })
    }
  })

  it('makes every touch button at least 44 CSS px', () => {
    for (const b of buttons(render(props()))) {
      expect((b.props.style as { minHeight: string; minWidth: string }).minHeight).toBe('44px')
      expect((b.props.style as { minHeight: string; minWidth: string }).minWidth).toBe('44px')
    }
  })
})

describe('the Paused overlay (Story 9.3, AC 4)', () => {
  const paused = props({ status: 'paused', announcement: 'Paused. Choose Resume to carry on.' })

  it('says Paused, offers a native Resume button and takes the play controls away', () => {
    const tree = render(paused)
    const overlay = labeled(tree, 'Paused')!
    expect(text(overlay.children)).toContain('Paused')
    expect(named(overlay.children)).toEqual(['Resume'])
    expect(labeled(tree, 'Play area: Tap test')).toBeUndefined()
    expect(named(tree)).not.toContain('Action')
  })

  it('resumes from the button', () => {
    const onResume = vi.fn()
    const overlay = labeled(render({ ...paused, onResume }), 'Paused')!
    ;(buttons(overlay.children)[0]!.props.onClick as () => void)()
    expect(onResume).toHaveBeenCalledOnce()
  })

  it('can still be closed while paused', () => {
    expect(named(render(paused))).toContain('Close mini-game')
  })
})

describe('the result (Story 9.3, AC 6)', () => {
  it('shows the score and Close, and no claim when none is offered', () => {
    const tree = render(props({ status: 'finished', result: { score: 7, claimable: false } }))
    expect(text(labeled(tree, 'Result')!.children)).toContain('Your score: 7')
    expect(named(tree)).toContain('Close mini-game')
    expect(named(tree).filter((n) => /claim/i.test(n))).toEqual([])
    expect(labeled(tree, 'Play area: Tap test')).toBeUndefined()
  })

  it('offers a native Claim button only when the host hands a claim over', () => {
    const onClaim = vi.fn()
    const tree = render(props({ status: 'finished', result: { score: 7, claimable: true }, onClaim }))
    const claim = buttons(tree).find((b) => text(b.children) === 'Claim reward')!
    ;(claim.props.onClick as () => void)()
    expect(onClaim).toHaveBeenCalledOnce()
  })

  it('names the close button for what it does when a reward is waiting (Story 9.5, deferred 9.3)', () => {
    const waiting = render(props({ status: 'finished', result: { score: 7, claimable: true }, onClaim: () => {} }))
    expect(named(waiting)).toContain('Close without claiming')
    expect(named(waiting)).not.toContain('Close mini-game')
    const nothing = render(props({ status: 'finished', result: { score: 7, claimable: false } }))
    expect(named(nothing)).toContain('Close mini-game')
  })

  it('closes from the button', () => {
    const onClose = vi.fn()
    const tree = render(props({ onClose }))
    const close = buttons(tree).find((b) => text(b.children) === 'Close mini-game')!
    ;(close.props.onClick as () => void)()
    expect(onClose).toHaveBeenCalledOnce()
  })
})

describe('in the app (Story 9.3)', () => {
  it('shows the host only when a session is open', () => {
    expect(text(expand(h(App, { reducedMotion: false })))).not.toContain('Tap test')
    expect(text(expand(h(App, { miniGame: props() })))).toContain('Tap test')
  })
})

// Story 9.4: the game's own view, inside the same host.
const catching = createSausageCatch(sausageCatchParams(balance))
const catchState = (ms: number, burntShare = 0.2): CatchState => {
  const g = createSausageCatch({ ...sausageCatchParams(balance), burntShare })
  let state = g.init(1, { timeScale: 1 })
  for (let t = 0; t < ms; t += 50) state = g.step(state, 50, [])
  return state
}
const catchProps = (patch: Partial<MiniGameHostProps> = {}, state = catchState(1000)) =>
  props({
    gameId: 'sausage-catch',
    name: 'Sausage Catch',
    hint: catching.hint,
    gameState: state,
    ...patch,
  })
const AREA = 'Play area: Sausage Catch'
const kinds = (trees: Tree[], kind: string) => all(trees).filter((e) => e.props['data-kind'] === kind)
const topOf = (e: El) => parseFloat(String((e.props.style as { top: string }).top))

const keysOf = (state: CatchState) => {
  const keys: unknown[] = []
  const walk = (node: ComponentChildren) => {
    if (node === null || node === undefined || typeof node !== 'object') return
    if (Array.isArray(node)) return node.forEach(walk)
    const vnode = node as VNode<Record<string, unknown>>
    if (vnode.props['data-kind'] === 'sausage' || vnode.props['data-kind'] === 'burnt') keys.push(vnode.key)
    walk(vnode.props.children as ComponentChildren)
  }
  walk(SausageCatchView({ state, reducedMotion: false }))
  return keys
}

describe('the Sausage Catch view (Story 9.4, AC 5)', () => {
  it('shows both hint lines and the rules as text, inside the play area', () => {
    const tree = render(catchProps())
    expect(text(tree)).toContain(catching.hint.primary)
    expect(text(tree)).toContain(catching.hint.keys)
    const area = labeled(tree, AREA)!
    expect(kinds(area.children, 'catcher')).toHaveLength(1)
    expect(text(kinds(area.children, 'catcher')[0]!.children)).toContain('Catcher')
  })

  it("keeps a sausage's key while it falls and when an older one lands, and gives two in one lane different keys", () => {
    const g = createSausageCatch(sausageCatchParams(balance))
    const seed = Array.from({ length: 200 }, (_, i) => i + 1).find((n) => {
      const d = g.init(n, { timeScale: 1 }).dealt
      return d[0]!.lane === d[1]!.lane
    })!
    const at = (ms: number) => {
      let state = g.init(seed, { timeScale: 1 })
      for (let t = 0; t < ms; t += 50) state = g.step(state, 50, [])
      return keysOf(state)
    }
    const before = at(1950)
    const after = at(2050)
    expect(before).toHaveLength(3)
    expect(new Set(before).size).toBe(3)
    expect(after).toEqual(before.slice(1))
  })

  it('tells a burnt sausage from a good one by shape and by label, not by color alone (WCAG 1.4.1)', () => {
    const good = kinds(render(catchProps({}, catchState(1000, 0))), 'sausage')
    const burnt = kinds(render(catchProps({}, catchState(1000, 1))), 'burnt')
    expect(good.length).toBeGreaterThan(0)
    expect(burnt.length).toBeGreaterThan(0)
    for (const g of good) expect(text(g.children)).toContain('Sausage')
    for (const b of burnt) {
      expect(text(b.children)).toContain('Burnt')
      expect(text(b.children)).toContain('\u2715')
    }
    const radius = (e: El) => (e.props.style as { borderRadius: string }).borderRadius
    expect(radius(good[0]!)).not.toBe(radius(burnt[0]!))
    expect(radius(burnt[0]!)).toBe('0')
  })

  it('explains the two shapes in words, with the penalty', () => {
    const t = text(render(catchProps()))
    expect(t).toMatch(/burnt/i)
    expect(t).toContain(`${balance.SC_BURNT_PENALTY} points`)
  })

  it('draws the fall smoothly, and in steps under reduced motion', () => {
    const state = catchState(1050, 0)
    const smooth = topOf(kinds(render(catchProps({ reducedMotion: false }, state)), 'sausage')[0]!)
    const stepped = topOf(kinds(render(catchProps({ reducedMotion: true }, state)), 'sausage')[0]!)
    expect(smooth).toBeCloseTo(52.5, 1)
    expect(stepped).toBeCloseTo(40, 5)
  })

  it('puts nothing in an animation or a transition', () => {
    for (const e of all(render(catchProps({ reducedMotion: true })))) {
      const style = (e.props.style ?? {}) as Record<string, unknown>
      expect(style.animation).toBeUndefined()
      expect(style.transition).toBeUndefined()
    }
  })

  it('keeps the moving parts out of the reading order and gives a plain text summary of the catcher', () => {
    const area = labeled(render(catchProps()), AREA)!
    const field = all(area.children).find((e) => e.props['aria-hidden'] === 'true')!
    expect(kinds(field.children, 'catcher')).toHaveLength(1)
    expect(text(area.children)).toMatch(/Catcher in lane 3 of 5/)
  })

  it('draws the catcher and a falling sausage in the same column when they share a lane', () => {
    const state = catchState(1050, 0)
    const area = labeled(render(catchProps({}, state)), AREA)!
    const left = (e: El) => parseFloat(String((e.props.style as { left: string }).left))
    const sausageLane = state.dealt[0]!.lane
    expect(left(kinds(area.children, 'sausage')[0]!)).toBeCloseTo(sausageLane * 20, 5)
    expect(left(kinds(area.children, 'catcher')[0]!)).toBeCloseTo(state.lane * 20, 5)
    for (const lane of [0, 4]) {
      const moved = createSausageCatch(sausageCatchParams(balance))
      const s = moved.step(moved.init(1, { timeScale: 1 }), 50, [{ kind: 'point', x: (lane + 0.5) / 5, y: 0.5 }])
      expect(left(kinds(labeled(render(catchProps({}, s)), AREA)!.children, 'catcher')[0]!)).toBeCloseTo(lane * 20, 5)
    }
  })

  it('is the generic text for any other game', () => {
    expect(kinds(render(props()), 'catcher')).toHaveLength(0)
  })
})

describe('the pointer and the on-screen buttons for Sausage Catch (Story 9.4, AC 4)', () => {
  const rect = () => ({ left: 100, top: 0, width: 100, height: 50 })
  const target = (captured = true) => ({ getBoundingClientRect: rect, hasPointerCapture: () => captured })

  it('moves the catcher while a press is held and the pointer moves, and not for a hover', () => {
    const onInput = vi.fn()
    const area = labeled(render(catchProps({ onInput })), AREA)!
    const move = area.props.onPointerMove as (e: unknown) => void
    move({ buttons: 1, isPrimary: true, clientX: 190, clientY: 10, currentTarget: target() })
    expect(onInput).toHaveBeenCalledWith({ kind: 'point', x: 0.9, y: 0.2 })
    onInput.mockClear()
    move({ buttons: 0, isPrimary: true, clientX: 150, clientY: 10, currentTarget: target() })
    move({ buttons: 1, isPrimary: false, clientX: 150, clientY: 10, currentTarget: target() })
    expect(onInput).not.toHaveBeenCalled()
  })

  it('ignores a move that this box does not hold the pointer for, such as a press that began on a button', () => {
    const onInput = vi.fn()
    const area = labeled(render(catchProps({ onInput })), AREA)!
    const move = area.props.onPointerMove as (e: unknown) => void
    move({ buttons: 1, isPrimary: true, pointerId: 3, clientX: 190, clientY: 10, currentTarget: target(false) })
    expect(onInput).not.toHaveBeenCalled()
  })

  it('clamps a drag that runs past the edge to the edge lane', () => {
    const onInput = vi.fn()
    const area = labeled(render(catchProps({ onInput })), AREA)!
    const move = area.props.onPointerMove as (e: unknown) => void
    move({ buttons: 1, isPrimary: true, clientX: 900, clientY: -40, currentTarget: target() })
    expect(onInput).toHaveBeenLastCalledWith({ kind: 'point', x: 1, y: 0 })
    move({ buttons: 1, isPrimary: true, clientX: -900, clientY: 400, currentTarget: target() })
    expect(onInput).toHaveBeenLastCalledWith({ kind: 'point', x: 0, y: 1 })
  })

  it('returns focus to the play area after a click with no pointer too, as a pointer click does (Story 10.6, AC 4)', () => {
    const focus = vi.fn()
    const container = { querySelector: vi.fn(() => ({ focus })) }
    const leftButton = buttons(render(catchProps())).find((b) => text(b.children) === 'Left')!
    ;(leftButton.props.onClick as (e: unknown) => void)({ detail: 0, currentTarget: { closest: () => container } })
    expect(focus).toHaveBeenCalledOnce()
  })

  it('returns focus to the play area after a pointer click on an on-screen button', () => {
    const focus = vi.fn()
    const container = { querySelector: vi.fn(() => ({ focus })) }
    const tree = render(catchProps())
    const leftButton = buttons(tree).find((b) => text(b.children) === 'Left')!
    const click = leftButton.props.onClick as (e: unknown) => void
    click({ detail: 1, currentTarget: { closest: () => container } })
    expect(focus).toHaveBeenCalledOnce()
    expect(container.querySelector).toHaveBeenCalledWith('[aria-label^="Play area"]')
  })

  it('still sends the action when the click has no section to refocus', () => {
    const onInput = vi.fn()
    const leftButton = buttons(render(catchProps({ onInput }))).find((b) => text(b.children) === 'Left')!
    ;(leftButton.props.onClick as (e: unknown) => void)({ detail: 1, currentTarget: { closest: () => null } })
    expect(onInput).toHaveBeenCalledWith({ kind: 'action', name: 'left' })
  })
})

describe('reduced motion reaches the host (Story 9.4, AC 5)', () => {
  it('passes the app setting on to the host', () => {
    const state = catchState(1050, 0)
    const a = topOf(kinds(expand(h(App, { reducedMotion: true, miniGame: catchProps({}, state) })), 'sausage')[0]!)
    const b = topOf(kinds(expand(h(App, { reducedMotion: false, miniGame: catchProps({}, state) })), 'sausage')[0]!)
    expect(a).toBeCloseTo(40, 5)
    expect(b).toBeCloseTo(52.5, 1)
  })
})
