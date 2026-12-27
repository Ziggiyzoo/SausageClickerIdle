import { catchView } from '../minigames/sausage-catch/game.ts'
import type { CatchState } from '../minigames/sausage-catch/game.ts'

// Sausage Catch's picture (Story 9.4). A sausage and a burnt sausage differ in shape (rounded against square with a cross) and
// in their word, so color is never the only cue (WCAG 1.4.1). The field is hidden from assistive technology because it
// changes every frame; the lane and the counts are plain text, and the hint explains the game. Under reduced motion a sausage
// jumps between a few rows and nothing glides (WCAG 2.3.3); the game itself needs the fall, which is why it is stepped rather
// than removed.
const REDUCED_STEPS = 5
// In rem, so a box grows with the text (WCAG 1.4.4, 1.4.12): a fixed pixel box clipped "Burnt" at 200% text.
const ITEM_HEIGHT = '4rem'

const field = { position: 'relative', height: '20rem', overflow: 'hidden' } as const
// The strip a sausage falls through ends where the catcher row begins, so a sausage at the bottom sits on the catcher.
const track = { position: 'absolute', top: 0, left: 0, right: 0, bottom: ITEM_HEIGHT } as const
const item = {
  position: 'absolute',
  width: '20%',
  height: ITEM_HEIGHT,
  boxSizing: 'border-box',
  overflow: 'hidden',
  overflowWrap: 'anywhere',
  textAlign: 'center',
  fontSize: '0.75rem',
  lineHeight: 1.15,
  padding: '0.125rem',
  border: '2px solid currentColor',
} as const
const sausage = { ...item, borderRadius: '16px', background: '#f4c9a0', color: '#000' } as const
const burnt = { ...item, borderRadius: '0', borderStyle: 'dashed', background: '#444', color: '#fff' } as const
const text = { margin: '8px' } as const

export function SausageCatchView({ state, reducedMotion }: { state: CatchState; reducedMotion: boolean }) {
  const view = catchView(state, reducedMotion ? REDUCED_STEPS : undefined)
  const width = 100 / view.lanes
  return (
    <>
      <div aria-hidden="true" style={field}>
        <div style={track}>
          {view.falling.map((f) => (
            <div
              key={f.index}
              data-kind={f.burnt ? 'burnt' : 'sausage'}
              style={{ ...(f.burnt ? burnt : sausage), left: `${f.lane * width}%`, top: `${f.fall * 100}%` }}
            >
              {f.burnt ? 'Burnt ✕' : 'Sausage'}
            </div>
          ))}
        </div>
        <div
          data-kind="catcher"
          style={{
            ...item,
            bottom: 0,
            left: `${view.lane * width}%`,
            background: '#cfe2ff',
            color: '#000',
            borderRadius: '4px 4px 12px 12px',
          }}
        >
          Catcher
        </div>
      </div>
      <p style={text}>
        Catcher in lane {view.lane + 1} of {view.lanes}. Sausages caught: {view.caught}. Burnt sausages caught:{' '}
        {view.burntCaught}.
      </p>
      <p style={text}>
        A sausage is rounded and says Sausage. A burnt sausage is square with a cross and says Burnt: catching one costs{' '}
        {view.burntPenalty} points.
      </p>
    </>
  )
}
