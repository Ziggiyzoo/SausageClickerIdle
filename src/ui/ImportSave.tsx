import { LiveRegion } from './LiveRegion.tsx'

// The saved time is shown only as a date and time of day; a savedAt past the largest Date cannot be shown.
const when = (savedAt: number): string => {
  const date = new Date(savedAt)
  return Number.isNaN(date.getTime()) ? 'an unknown time' : date.toLocaleString()
}

// Plain data: every string here is shown as a text node, never as markup (ASVS 1.5.2, 3.2.2).
export type ImportPreviewView = {
  readonly dimension: number
  readonly region: string
  readonly location: string
  readonly savedAt: number
  readonly gameVersion: string
}

export type ImportView =
  // Asking for a save. `error` is what was wrong with the last one, already written for a player.
  // `text` is what the player last gave, put back in the box.
  | { readonly stage: 'form'; readonly error: string | null; readonly text?: string }
  // A valid save is shown and nothing has changed. `replaces` says what a confirmation replaces.
  | { readonly stage: 'preview'; readonly preview: ImportPreviewView; readonly replaces: 'game' | 'saves' }
  | { readonly stage: 'working' }
  // The game was stopped and the imported one could not be stored: only a reload goes on.
  | { readonly stage: 'stopped'; readonly message: string }

export type ImportSaveProps = {
  readonly view: ImportView
  readonly onCheck: (text: string) => void
  readonly onFile: (file: File) => void
  readonly onConfirm: () => void
  readonly onCancel: () => void
  readonly onReload: () => void
  readonly nested?: boolean
}

const buttonStyle = { minHeight: '44px', minWidth: '44px', font: 'inherit' }

type Readable = { readonly value: string }

// No hooks: the stage is a prop the caller owns. The same control is the
// import slot of the all-keys-failed screen.
// The status region is outside every stage, so it is in the page, empty, before "Importing" is first said (WCAG 4.1.3).
export function ImportSave(props: ImportSaveProps) {
  const working = props.view.stage === 'working'
  return (
    <div>
      <LiveRegion text={working ? 'Importing your save. Please wait.' : ''} seq={working ? 1 : 0} />
      <ImportStage {...props} />
    </div>
  )
}

function ImportStage({ view, onCheck, onFile, onConfirm, onCancel, onReload, nested }: ImportSaveProps) {
  const Heading = nested === true ? 'h3' : 'h2'
  if (view.stage === 'preview') {
    const { preview } = view
    return (
      <section aria-labelledby="import-preview-heading">
        {/* The controller moves focus here because the form the player used is gone (WCAG 3.3.6, 2.4.3). */}
        <Heading id="import-preview-heading" tabIndex={-1}>
          {view.replaces === 'game' ? 'Replace your current game with this save?' : 'Use this save?'}
        </Heading>
        <dl>
          <dt>Dimension</dt>
          <dd>{preview.dimension}</dd>
          <dt>Location</dt>
          <dd>
            {preview.region}, {preview.location}
          </dd>
          <dt>Saved</dt>
          <dd>{when(preview.savedAt)}</dd>
          <dt>Made by game version</dt>
          <dd>{preview.gameVersion}</dd>
        </dl>
        <p>
          {view.replaces === 'game'
            ? 'This replaces your current game. A copy of your current game is kept in your backups first.'
            : 'This replaces the saves listed above: the current save at once, and any older backups as the game saves later. The text of the current save is copied into backup 1 first, if it can be read, and later saves can push it out.'}
        </p>
        <button type="button" onClick={onConfirm} style={buttonStyle}>
          Replace my game with this save
        </button>{' '}
        <button type="button" onClick={onCancel} style={buttonStyle}>
          No, keep my game
        </button>
      </section>
    )
  }
  if (view.stage === 'working') {
    return (
      <section aria-labelledby="import-heading">
        <Heading id="import-heading" tabIndex={-1}>
          Import a save
        </Heading>
      </section>
    )
  }
  if (view.stage === 'stopped') {
    return (
      <section aria-labelledby="import-heading">
        <Heading id="import-heading" tabIndex={-1}>
          Import a save
        </Heading>
        <p role="alert">{view.message}</p>
        <button type="button" onClick={onReload} style={buttonStyle}>
          Reload the game
        </button>
      </section>
    )
  }
  const { error } = view
  return (
    <section aria-labelledby="import-heading">
      <Heading id="import-heading" tabIndex={-1}>
        Import a save
      </Heading>
      <p id="import-hint">
        Paste a save code that starts with SC1:, or the text of a save file. You will see what it holds before anything
        is replaced.
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          const box = event.currentTarget.elements.namedItem('text') as unknown as Readable | null
          onCheck(box?.value ?? '')
        }}
      >
        <label htmlFor="import-text">Save code or save file text</label>
        <textarea
          id="import-text"
          name="text"
          rows={4}
          defaultValue={view.text ?? ''}
          spellcheck={false}
          autocomplete="off"
          aria-describedby={error === null ? 'import-hint' : 'import-hint import-error'}
          aria-invalid={error === null ? undefined : 'true'}
          style={{ display: 'block', width: '100%', boxSizing: 'border-box', font: 'inherit' }}
        />
        {error === null ? null : (
          <p id="import-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" style={buttonStyle}>
          Check this save
        </button>
      </form>
      <p>
        <label htmlFor="import-file">Or choose a save file</label>
        <input
          id="import-file"
          type="file"
          accept=".json,application/json,text/plain"
          onChange={(event) => {
            const input = event.currentTarget
            const file = input.files?.[0]
            // Cleared so that choosing the same file again, after fixing it, fires another change.
            input.value = ''
            if (file !== undefined) onFile(file)
          }}
        />
      </p>
    </section>
  )
}
