# Epic 11 Context: Regions 2 and 3 (P2-E1)

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Extend the game past the Village Fête so a player can move from Cart to Stand on the High Street and then to Van on the Seaside Promenade. Give each region its own Batterside branches, items and progression rewards. Measure play through region 3 with the headless harness and keep the established region 1 pace on the same shipped config. This serves G1 and G2.

## Stories

- Story 11.1 — Tier-up into regions 2 and 3.
- Story 11.2 — Phase 2 harness run and the regions 2 and 3 targets.
- Story 11.3 — Item 5 to 8 signature effects and the offline-rate clamp.
- Story 11.4 — Tier-up dialog and the nine-row item list.
- Story 11.5 — Next milestone in the item list.
- Story 11.6 — Region achievements.

## Requirements & Constraints

- A win waits for the player to Move on. Leaving a region's last location records dominance and takes the player to the first location of the next region, where the business tier rises and the new region's items unlock. Items stay available across later locations in the same dimension. The tier grants no direct income multiplier. Shares from conquered locations scale with their region tier.
- Each regional final win records conquest immediately. The final win in the configured unlock region ends play progression there until Ascend ships. The existing end-of-slice experience lets the player keep playing there. The region 1 final win earns Fête Worse Than Death and unlocks bulk-buy.
- Phase 1 saves resume at their existing location. A player who had finished region 1 can Move on and re-score that departure using the saved peak share and elapsed hold time. Version 5 clears the old slice flag at 1.4 and requires the current location’s conquest record at every regional final win. Each save format or meaning change ships its migration and new synthetic fixture. Released fixtures stay fixed.
- Level-1000 effects are covered with test setup. The Phase 2 balance targets do not require later items to reach 1000. A single clamp caps the effective offline rate even with every contributing source.
- Prove region 1's existing targets on nominal bounds. Record changes to golden results and explain them. Report a tolerance pass to the owner. Rival, event and economy-wide changes need an owner decision supported by before-and-after runs across seeds 1 to 20.

## Technical Decisions

- Use the GDD tables for regions, branches, item economics and new tunables. Region and location steps scale the rival base. All regions share the three rival events.
- Both harness phases consume the shipped config. A phase selects the targets and stop rule. Phase 1 stops progression at region 1's final win, with the income-curve horizon as a time floor. Phase 2 continues to the unlock and gains its own stages and targets. Per-PR checks cover the relevant active and idle runs. The mixed-session time-to-unlock target belongs to nightly and exit checks.
- Keep progression in core so UI, saves and harness use the same rules. Test config and save validation at their boundaries. Follow the core size watch and keep new shell wiring outside the main entry point.

## UX & Interaction Patterns

The tier-up notice names the new tier, items and rival branch, and at the first tier-up tells the player about bulk-buy. Announce it and support keyboard access without trapping focus. Reach every buyable row with its digit key, including all nine region 3 rows. Show each item's next milestone and multiplier with an accessible text equivalent.

## Cross-Story Dependencies

Tier-up rules and save compatibility precede later-region harness targets and dialog work. The QA target bounds, profiles and seeds precede adding a Phase 2 target. The clamp accommodates the Deckchair effect and later permanent-tree bonuses. The final-region flag becomes the Ascend unlock in Epic 12, which also resets regional item access for a new dimension.
