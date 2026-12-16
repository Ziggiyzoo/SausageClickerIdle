# Epic 2 Context: Items, Grill Master and milestones

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

A player can click Grill Master, buy the four region 1 items and watch milestones multiply income, with the click cap enforced in the core. Serves G1 (a satisfying economy) and G2 (balance verifiable by harness).

## Stories

- Story 2.1: Buy items and earn Cash
- Story 2.2: Grill Master click item
- Story 2.3: Core-enforced click cap
- Story 2.4: Milestone tiers
- Story 2.5: Signature effects at level 1000

## Requirements & Constraints

- Grill Master is a levelled click item; click value is a flat part scaled by level and multipliers plus a share of income per second. It resets on location move.
- Counted clicks are capped per second inside the core, never in the UI.
- All tunables live in `src/data` config; costs, cash and rates are `Big`; counts below 2^53 are plain numbers.
- Action payloads are untrusted (ASVS 2.2.1).

## Technical Decisions

- `apply` is pure and returns deep-frozen state; failures return the identical state object.
- Derived values (income, costs, click value) come from `derive`, memoised on revision; they are never stored in state.
- The runtime steps the core to now before applying an action. Click tokens (a bucket on simulation time) arrive in Story 2.3 and are not saved.
- Events go to the outbox for audio; raised by the owning story.

## Cross-Story Dependencies

- Story 2.3 gates `click` behind the token bucket; 2.4 adds multipliers to `clickValue`; Epic 4 adds event counters to clicks.
