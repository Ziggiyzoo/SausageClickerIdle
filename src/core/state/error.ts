export class StateError extends Error {
  constructor(detail: string) {
    super(`Invalid state operation: ${detail}`)
    this.name = 'StateError'
  }
}
