import { useState } from 'preact/hooks'
import type { ComponentChildren } from 'preact'
import { TABS, nextTab } from './tabs.ts'
import type { TabId } from './tabs.ts'

// The tablist pattern (WAI-ARIA authoring practices; WCAG 4.1.2, 2.1.1): one tab in the tab order, arrows, Home and End
// move and select, and Tab leaves for the panel. The selected tab is the one piece of UI state in the shell, so it is the
// one component allowed `useState` (src/ui/useGame.test.ts).
export function TabBar({ panels }: { readonly panels: Readonly<Record<TabId, ComponentChildren>> }) {
  const [selected, setSelected] = useState(0)
  const onKeyDown = (event: KeyboardEvent) => {
    // Alt+Left is the browser's Back, and Ctrl or Meta with arrows are shortcuts of the page and the system.
    if (event.altKey || event.ctrlKey || event.metaKey) return
    // Moves from the tab that has focus: a click that does not focus a button (Safari, Firefox on macOS) leaves focus
    // on another tab than the selected one.
    const tabs = (event.currentTarget as HTMLElement | null)?.parentElement?.children
    const from = tabs === undefined ? selected : Array.prototype.indexOf.call(tabs, event.currentTarget)
    const next = nextTab(from < 0 ? selected : from, event.key, TABS.length)
    if (next === null) return
    event.preventDefault()
    setSelected(next)
    ;(tabs?.[next] as HTMLElement | undefined)?.focus?.()
  }
  const current = TABS[selected]!
  return (
    <section aria-label="Tabs" class="tabs">
      <div role="tablist" aria-label="Game sections" class="tablist">
        {TABS.map((tab, i) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`tab-${tab.id}`}
            aria-selected={i === selected ? 'true' : 'false'}
            // Only the selected tab's panel is in the page, so only it can be controlled.
            aria-controls={i === selected ? `panel-${tab.id}` : undefined}
            tabIndex={i === selected ? 0 : -1}
            onClick={() => setSelected(i)}
            onKeyDown={onKeyDown}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id={`panel-${current.id}`}
        aria-labelledby={`tab-${current.id}`}
        tabIndex={0}
        class="tabpanel"
      >
        <h2>{current.label}</h2>
        {panels[current.id]}
      </div>
    </section>
  )
}
