import { Component } from 'preact'
import type { ComponentChildren } from 'preact'

// An error thrown while a store-driven re-render draws the shell (a selector, a component) happens inside Preact, outside the
// render guard, so the guard's `onBroken` never runs: the page would keep a half-updated tree while the game goes on and saves.
// The boundary draws nothing for the shell and tells the page, which stops the game and says so (Story 10.2).
export class ShellBoundary extends Component<
  { readonly onError: (error: unknown) => void; readonly children?: ComponentChildren },
  { readonly failed: boolean }
> {
  override state = { failed: false }
  // Several components can throw in one pass; the page is told once, with the first error.
  private reported = false
  static getDerivedStateFromError() {
    return { failed: true }
  }
  override componentDidCatch(error: unknown) {
    if (this.reported) return
    this.reported = true
    this.props.onError(error)
  }
  override render() {
    return this.state.failed ? null : this.props.children
  }
}
