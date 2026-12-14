// `path` is the dotted location of the first failure (for example `items.0.baseCost`), or the
// override key when one was given, so the harness can report exactly what to fix.
export class ConfigError extends Error {
  readonly path: string
  readonly detail: string
  constructor(path: string, detail: string) {
    super(path === '' ? `Invalid config: ${detail}` : `Invalid config at ${path}: ${detail}`)
    this.name = 'ConfigError'
    this.path = path
    this.detail = detail
  }
}
