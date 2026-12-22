// What went wrong, as a code a screen can branch on. The message names the cause in plain words and never carries a
// stack trace, a library error or a long run of the input, because it is shown to the player and copied into reports.
export type SaveErrorCode =
  // Not text, or text that is not JSON (cut short or damaged).
  | 'unreadable'
  | 'too-large'
  // Not a save envelope of this game.
  | 'format'
  // Saved by a newer build; never downgraded.
  | 'newer-version'
  | 'checksum'
  // An older save that a step of the migration chain could not carry to this version.
  | 'migration'
  // The envelope is sound but the payload fails its schema or a rule of the game.
  | 'invalid'

export class SaveError extends Error {
  readonly code: SaveErrorCode
  constructor(code: SaveErrorCode, detail: string) {
    super(detail)
    this.name = 'SaveError'
    this.code = code
  }
}
