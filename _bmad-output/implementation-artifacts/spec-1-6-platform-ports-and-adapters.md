---
title: 'Story 1.6: Platform ports and adapters'
type: 'feature'
created: '2026-12-14'
status: 'in-review'
baseline_commit: 'd027120758a47627d4c6adf3a02cf713bbcb63a0'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-1-context.md'
  - '{project-root}/src/AGENTS.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The shell (Story 1.7) needs storage, time, RNG, lifecycle and frame scheduling, but `core` and `runtime` may not touch the browser. Without ports and in-memory fakes, the shell cannot be tested without a browser.

**Approach:** Add `core/ports` (types only) for `StorageAdapter`, `Clock`, `RngFactory`, `Lifecycle`, `FrameScheduler`, `AdProvider`, `Entitlements` and a `Platform` bundle. Add `platform/web` (browser implementations) and `platform/memory` (fakes driven by the test). Serves FR44, NFR12 (architecture 5.2).

## Boundaries & Constraints

**Always:** Owner delegated every design decision to the agent (2026-12-14). Shapes follow architecture 5.2. Web adapters take their browser objects by injection and default to the globals, so Vitest (node) can test them with spies. Web `write` runs `localStorage.setItem` synchronously before it returns, because `pagehide` handlers cannot await; a `setItem` failure comes back as a rejected promise, never a sync throw. `navigator.storage.persist()` is called once, on the first write, and its failure is ignored. The web `Platform` has no `ads` and an `Entitlements` that owns nothing. Memory clock time moves only when the test advances it.

**Never:** No `runtime` code, autosave or save format (1.7, 7.x). No ad or purchase code, no Capacitor package (Phase 4). No new dependency. No `.github/` change. `ui` does not import `platform`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Write | `write(k, v)` | `setItem` already ran when the call returns; promise resolves | N/A |
| Write fails | `setItem` throws (quota) | returns a rejected promise | rejection carries the error |
| Persist once | three writes | `persist()` called once | rejection or missing API ignored |
| Read missing | unknown key | resolves `null` | N/A |
| Fake clock idle | no `advance` | `wallNow`, `monotonicNow` unchanged | N/A |
| Wall jump | `setWall(earlier)` | wall moves, monotonic does not | N/A |
| Lifecycle | visibility hidden, `pagehide` | matching callbacks once; unsubscribe stops them | N/A |
| Frames | `request`, then `cancel` | callback never runs | N/A |
| Frames, no rAF | rAF absent | interval fallback drives the callback | N/A |

</frozen-after-approval>

## Code Map

- `src/core/ports/*.ts` -- one type file per port, `index.ts` re-exports; `Rng` comes from `core/rng`.
- `src/platform/web/*.ts` -- `createWebStorage`, `createWebClock`, `createWebLifecycle`, `createWebFrameScheduler`, `createWebEntitlements`, `createWebRngFactory`, `createWebPlatform`.
- `src/platform/memory/*.ts` -- `createMemoryStorage`, `createFakeClock`, `createFakeLifecycle`, `createManualFrameScheduler`, `createMemoryEntitlements`, `createMemoryPlatform`.
- `src/platform/index.ts` -- replaces the placeholder; re-exports both.
- Reuse `createRng` from `core/rng`. ESLint and dependency-cruiser already allow `platform -> core`; no config change.

## Tasks & Acceptance

**Execution:**
- [x] `src/platform/**/*.test.ts`, `src/core/ports/ports.test.ts` -- failing tests first (ATDD); see them fail
- [x] `src/core/ports/*` -- types only
- [x] `src/platform/web/*`, `src/platform/memory/*`, `src/platform/index.ts` -- implementations

**Acceptance Criteria:**
- Given `core/ports`, then it exports no runtime values and its index names the seven ports (type-level check under `tsc`).
- Given the web platform, when built, then `ads` is undefined and `entitlements.owned` is false for any SKU.
- Given the web `StorageAdapter`, when `write` is called, then `setItem` has run before the promise is returned (spy), and `persist` ran once.
- Given the fake clock, then `wallNow` and `monotonicNow` move only on `advance` or `setWall`.
- Given the PR, then it carries a Capacitor WebView compatibility checklist.

## Implementation Notes

- `Platform` bundle type added beside the seven ports; `ads` is optional so the web build omits it.
- `createWebPlatform` takes an optional `storage` override for tests. With none, it reads `localStorage` and `navigator.storage.persist` at call time.
- Web frame fallback: one 16 ms interval serves all pending requests and stops when none remain. A hidden tab's slow timers are Story 1.7's concern.
- Memory fakes: `createFakeClock` (`advance`, `setWall`), `createMemoryStorage` (`dump`, `failWrites`), `createFakeLifecycle` (`hide`, `show`, `pageHide`), `createManualFrameScheduler` (`tick`, `pending`), `createMemoryEntitlements` (`grant`, `restorable`).
- No `.github/` change and no new dependency. Capacitor checklist is in the PR description.

## Spec Change Log

## Review Triage Log

Three layers (Blind Hunter, Edge Case Hunter, Verification Gap), 2026-12-14. Owner delegated decisions to the agent.

| Finding | Verdict | Action |
|---|---|---|
| Cancel inside a tick or fallback batch still ran the cancelled callback (memory and web) | high | Patched: entries stay queued until their turn; tests added |
| A throwing callback dropped the rest of the batch (and skipped `halt`) | medium | Patched: run all, rethrow the first error; tests added |
| `createWebStorage()` threw at construction when `localStorage` access throws | medium | Patched: blocked store rejects on use; test added |
| Non-Error throw lost its value | low | Patched: kept as `cause`; test added |
| Fake lifecycle called a subscriber removed mid-pass | low | Patched; test added |
| Fake clock accepted NaN in constructor and `setWall` | low | Patched; test added |
| `restorable` list not copied | low | Patched; test added |
| Garbled comment in `storage.ts` | low | Patched |
| No fake `AdProvider` in `platform/memory` | medium | Deferred to the first ad story |
| Default browser-global wiring untested | medium | Deferred to Story 1.7, where the shell first uses it |
| Memory storage cannot fail `read` or `remove` | low | Rejected: extra surface; add with the first test that needs it |
| `persist` not consumed by a failed first write | low | Rejected: retry on the next write is harmless |
| rAF given without cAF makes `cancel` a no-op | low | Rejected: both come from one browser global pair |
| No `pageshow` or `freeze` handling | low | Rejected: architecture 5.2 names visibility and `pagehide` only |
| `fromSeed` does not validate | false | `createRng` throws `RngError` on a bad seed |
| Ports type test is shallow; duplicate RNG lambda | low | Rejected: `tsc` checks shapes through the adapters |
| Web lifecycle defaults throw outside a browser | low | Rejected: browser-only module; the error names the missing global |
| Spec status and sprint status differ | low | Patched: sprint status set to `review` |

### Second review (2026-12-14, PR review pass)

Four layers (adds Acceptance Auditor). No acceptance-criteria failures. Owner delegated decisions to the agent.

- Patched: rAF without cAF now throws at construction (reverses the earlier rejection; a silent no-op cancel breaks the "cancel: callback never runs" row).
- Patched: web lifecycle outside a browser now throws a named error on subscribe (the earlier log claimed this already; it was a bare `TypeError`). Checked on subscribe, not construction, because `createWebPlatform` builds it eagerly under node tests.
- Patched: fake lifecycle runs every subscriber and rethrows the first error, matching the frame fakes.
- Patched: web fallback drops the batch and stops the timer when `now()` throws; a throwing `setInterval` no longer leaves an orphaned request.
- Patched: memory RNG test now proves different seeds differ. Test titles use US spelling; dangling "seed 8" comment references removed; sprint status marks 1.4 and 1.5 `done`.
- Deferred: cancel-releases-timer assertion, `createWebPlatform({ storage })` persist wiring, memory `read`/`remove` failure hooks, fake time linking, bfcache restore signal, `persist` retry. Each waits for the first story that needs it.
- Rejected: barrel exports fakes (tree-shaken; split entry point is a 1.7 architecture call), `visibilityState` edge states, tick monotonic validation, cross-realm error wrapping.

## Verification

**Commands:**
- `scripts/toolchain-check.sh` -- expected: exit 0
- `make lint unit` -- expected: exit 0
