# Sausage Clicker — Phase Map

Companion to `sausage-clicker-seed.md`. Each phase is one BMAD epic set and one sprint plan. Playtest after Phases 1 and 2.

| Phase | Goal | Playtest |
|---|---|---|
| 1 | Core-loop slice: is the loop fun? | Internal + harness |
| 2 | Through the first dimension: does it last? | Friends (hosted build) |
| 3 | Full hand-made game + endless content | Friends |
| 4 | Mobile, ads, real money | Closed mobile test |
| 5 | Art and audio direction | — |
| 6 | Challenge runs | — |

---

## Phase 1 — Core-loop slice

**In scope**
- Region 1 only: Village Fête (Cart), 3–5 locations, first 4 items.
- Grill Master with click cap.
- Milestones: all three tiers, with signature effects for Phase 1 items and Grill Master.
- Market share: rival curve, win threshold, "Move on", dominance.
- Rival events with click counters.
- Location prestige, dividends (additive %, upgrades priced in seconds of income).
- Shares and a basic Franchise tree.
- Achievements: core hand-made set, generated families, first-1000-milestone achievement, bulk-buy unlock, auto-counter unlock.
- Offline progress: base rate/cap, welcome-back ×2 via mini-game, before-you-go boost via mini-game, Night Shift purchase, clock-backwards guard.
- Saves: autosave, versioned schema with migrations, export/import, 3 backups.
- Number formats and settings.
- Customers: food critic, bulk order.
- Mini-game interface + Sausage Catch.
- Platform adapters (no ad provider, no entitlements).
- Debug panel (dev builds only).
- Copy diagnostics.
- Balance harness CLI + CI.
- Portrait-first UI shell; tabs shown only for Phase 1 features.

**Out of scope:** regions 2+, dimension prestige, permanent tree, twists, Condiment Timing, Arcade tab, investor and rival spy customers.

**End of content:** beating region 1's final location triggers the region-complete achievement, then an end-of-slice screen.

**Suggested epic order** (harness early, so every later story is validated):
1. Core engine: state model, tick loop, big numbers, seeded RNG, config loading
2. Items, Grill Master, milestones
3. Balance harness + debug panel + CI
4. Rival, market share, rival events
5. Location prestige, dividends, shares, Franchise tree
6. Offline progress
7. Saves, settings, number formatting
8. Achievements
9. Customers, mini-game interface, Sausage Catch
10. UI shell and polish

**Exit criteria**
- Harness passes Phase 1 targets (first location win, first region complete, stall detection, dividend share band) for idle and active profiles.
- All unit and end-to-end tests pass.
- Save round-trip and migration tests pass.
- Full internal playthrough of region 1.

---

## Phase 2 — Through the first dimension

**Adds**
- Regions 2–3: High Street (Stand), Seaside Promenade (Van), with their items, signature effects and region tier-up.
- Dimension prestige with `dimensionUnlockRegion = 3`; dimension currency.
- Permanent tree: multipliers, offline rate/cap upgrades, QoL unlocks, content unlocks.
- 2 dimension twists + twist choice screen.
- Condiment Timing mini-game; Arcade tab.
- Customers: investor, rival spy.
- Dimension-2 content unlock shows a placeholder until Order Memory arrives in Phase 3.
- Hosted static test build.

**Exit criteria**
- Harness passes Phase 2 targets, including first dimension.
- Hosted build live; friends' playtest run; feedback gathered via copy diagnostics.

---

## Phase 3 — Full hand-made game and endless content

- Regions 4–8 (Music Festival → Nationwide); `dimensionUnlockRegion = 8`.
- Generated regions beyond Nationwide (names, multipliers on existing items).
- More hand-made twists + generated twist combinations.
- Order Memory (dimension-2 unlock); dimension-3 customer type.
- Full achievement list.
- Full balance pass across all regions and at least three dimensions.

---

## Phase 4 — Mobile

- Capacitor wrapper (Android, iOS).
- Rewarded ads through the ad-provider interface; mini-game cooldown tuned against ad income.
- Real-money permanent offline boost through the entitlement interface (app store as source of truth, restore purchases).
- UK GDPR consent for personalised ads; privacy policy.
- Check app store billing rules at the time (they vary by region and have changed recently).
- Harness payer profile; non-paying baseline must still pass.

---

## Phase 5 — Art and audio direction

- Define the art direction; fill the art slots (stand per tier, rival shop per region, customer per type, map tiles).
- Audio against the existing event hooks.

---

## Phase 6 — Challenge runs

- Optional restricted runs (e.g. no clicking, one item only) with unique permanent rewards.
