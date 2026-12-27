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
  static getDerivedStateFromError() {
    return { failed: true }
  }
  override componentDidCatch(error: unknown) {
    this.props.onError(error)
  }
  override render() {
    return this.state.failed ? null : this.props.children
  }
}
