export class RngError extends Error {
  constructor(detail: string) {
    super(`Invalid RNG input: ${detail}`)
    this.name = 'RngError'
  }
}
