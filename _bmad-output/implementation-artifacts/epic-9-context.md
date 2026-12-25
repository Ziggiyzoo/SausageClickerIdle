# Epic 9 Context: Customers, mini-game interface and Sausage Catch

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Customers visit during active play and offer a free reward, and a bigger reward through the Sausage Catch mini-game; the welcome-back x2 and before-you-go boost claims also use it. This gives active play something to notice and serves the goal that play is rewarded but never required.

## Stories

- Story 9.1: Customers visit and are announced
- Story 9.2: Free customer rewards
- Story 9.3: Mini-game interface, host and registry
- Story 9.4: Sausage Catch
- Story 9.5: Bigger customer rewards through the mini-game
- Story 9.6: Offline claims through Sausage Catch

## Requirements & Constraints

- A customer appears about every `CUSTOMER_INTERVAL` while the game is open and stays `CUSTOMER_STAY_SECONDS` times the Relaxed timing scale; none appear hidden or offline. The active customer is never saved.
- Phase 1 types: Food critic (free: income x2 for 30 s, a timed effect paying no currency) and Bulk order (free: Cash of 60 s of income). The bigger rewards are x5 for 60 s and 900 s of income. Customers never pay Dimension currency or anything permanent. Move on clears the customer and timed boosts.
- Mini-game rewards scale by band (0.4, 0.6, 0.8, 1) times `MINIGAME_REWARD_CAP` (0.8), and never fall below the free reward; a shared cooldown (`MINIGAME_COOLDOWN`) applies.
- WCAG 2.2.1 (Relaxed timing stretches the stay; dismissing is the way to turn it off), 4.1.3 (polite live region), 2.1.1 (native buttons). Epic 10 builds the shell; Epic 9 builds the minimum accessible components.
- Stories 9.2, 9.5 and 9.6 are balance-affecting: harness `takesFreeCustomers` on the clicking profiles, golden report regenerated, retunes of placeholders only as the owner decisions allow.

## Technical Decisions

- Customers are a chain of boundaries (`customerSpawn`, `customerLeave`) drawing from the `customers` RNG stream; the core reads a `timeScale` supplier from the shell.
- Timed effects are read through `derive`; a boundary ends them, and every boundary and every action that changes income bumps the revision.
- A reward is applied by a core action; the win check and the achievements run after it on the same revision.
- A story that changes what a save holds states whether `SCHEMA_VERSION` bumps.

## Cross-Story Dependencies

- 9.2 builds on 9.1's customer; 9.3 builds the mini-game host and registry; 9.4 builds Sausage Catch on it; 9.5 offers the bigger reward through it; 9.6 routes the offline claims through it.
