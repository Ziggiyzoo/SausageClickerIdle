# Decision log: Sausage Clicker GDD

Workspace: `_bmad-output/planning-artifacts/gdds/gdd-SausageClickerIdle-2026-12-11/`

## v0.1 (2026-12-11), Create, Express mode

| # | Decision | Source | Status |
|---|---|---|---|
| D1 | Intent Create; working mode Express (seed settles the design; kickoff prompt forbids reopening it). | Owner kickoff prompt | Settled |
| D2 | Game type `idle-incremental`; engine-specific template sections marked N/A. | Seed §1, §10 | Settled |
| D3 | All seed decisions carried unchanged. Numbers marked (placeholder) stay placeholders. | Seed header | Settled |
| D4 | Dimension prestige: finishing the `dimensionUnlockRegion` final location unlocks a manual "Ascend" button, mirroring "Move on". No automatic ascent. | Gap: seed §2 says "completing the unlock region" and Phase 2 sets it to 3, the same region as a tier-up | **[ASSUMPTION] awaiting owner** |
| D5 | Dimension-2 content unlock in Phase 2 shows a placeholder until Order Memory ships in Phase 3. Not a contradiction: the phase map states it. | Phase map, Phase 2 | Settled |
| D6 | Shares per second: `sharesPerSec = SHARES_BASE * SHARES_TIER_GROWTH^(tier-1) * (1 + dominanceBonus)`. | Gap: seed §3.1 gives no numbers | **[ASSUMPTION] awaiting owner** |
| D7 | Customer split kept: food critic and bulk order in Phase 1; investor and rival spy in Phase 2; one further type unlocked at dimension 3. | Seed §4, phase map | Settled |
| D8 | Rival chain "Batterside", owner "Sir Reginald Batterby", branch names per location. Original working names; trademark check before any release. | Seed §12.1 | **[ASSUMPTION] awaiting owner** |
| D9 | Item lists, signature effects, formulas, achievements, twists and location counts proposed for regions 1 to 3; regions 4 to 8 outlined. | Seed §12.2 to §12.9 | **[ASSUMPTION] awaiting owner** |
| D10 | Success Metrics taken from seed §11 targets, measured by the balance harness and playtest notes. No telemetry exists, so no metric relies on it. `planning.md` metric rules adapted: they are written for PRDs. | `docs/standards/planning.md` | **[ASSUMPTION] awaiting owner** |
| D11 | Accessibility: `accessibility-web.md` applies (browser build). ASVS L2 applies to save import and, in Phase 4, ads and purchases; most chapters are n/a (no backend). Chapter table belongs in the architecture. | `docs/standards/` | **[ASSUMPTION] awaiting owner** |
| D12 | Keyboard bindings (Space/Enter click, 1 to 9 buy) and a "Relaxed timing" setting, because 15 s customers and 30 s mini-games touch WCAG 2.2.1/2.2.6 under `accessibility-web.md`. | Gap: seed §4, §7 vs accessibility standard | **[ASSUMPTION] awaiting owner** |
| D13 | Phase 2 epic list is proposed; the phase map names only Phase 1 epics. | Gap: phase map | **[ASSUMPTION] awaiting owner** |

| D14 | Performance targets (60 fps, 3 s load, 1 s offline catch-up) and mini-game reward bands proposed. | Gap: validator finding on unmeasurable performance text | **[ASSUMPTION]** |

## v0.2 Finalize (2026-12-11)

**Owner approval:** the owner replied "That looks good, please run finalize" to the draft summary that listed D4 to D13. That is recorded as approval in principle of the proposals. The owner has not reviewed each by name, and a later change request overrides any of them.

**Reconciliation and validation findings fixed**
- Added the missing seed §7 mini-game spec and the Arcade no-rewards rule (new Mini-games section).
- Added the harness spec (seed §11) and a consolidated Balance constants table.
- Dimension 2 and 3 content unlocks restored as milestones on reaching the dimension (seed §3.7), not permanent-tree purchases. This also removes an inert Phase 2 gate.
- Rival event counters restored to scale with Grill Master value (seed §2.2). Rival spy rewards now follow the seed's free and bigger split and pay Cash.
- Restored seed wording for pillars 1 and 2, the "Expensive" Night Shift, and the one-achievement-per-item rule for level 1000.
- Corrected the USP on prestige loops, `SHARES_DOMINANCE_MAX` unit, item count wording, duplicate "Night Owl" names, and the Phase tags of hidden jokes and the dimensions-completed family.
- Currency tagging: one note covers permanent multipliers; welcome-back pays Cash; offline routes tag effect and cost currency separately.
- Restored dropped rationale: story arc, trademark reason, click cap, first-1000, absurdity escalation, active-play rewards.
- Settings list, Phase 4 cooldown tuning and store restore, and hosting wording restored from the seed.
- Phase 1 exit criteria completed; Phase 1 epics now cover platform adapters and copy diagnostics; epic IDs are unique.

**Not changed, and why**
- Stack, adapter and save constraints stay in Technical Specifications: they are fixed constraints in seed §10, which the owner said not to reopen. The section now says so. Validator finding 17 is therefore recorded as accepted.
- The seed's Condiment Timing "From start" conflicts with the phase map's Phase 2. The GDD records both: design availability and shipping phase.
- The `DIVIDEND_CAP` is an addition the seed does not have, flagged in the constants table.
- Epics have no story lists yet, because stories are created in the next step.

**Narrative flag:** the idle-incremental genre guide carries none, so no `gds-create-narrative` handoff is offered. `external_handoffs` is empty.

## Open for owner
1. Trademark check on Batterside and Sir Reginald Batterby before any release.
2. Confirm or replace D4, D6, D8 to D14 individually if any were not what the owner meant.
3. The owner sets the number of friends invited to the Phase 2 playtest.
4. Test design with the owner finalises the harness targets.
