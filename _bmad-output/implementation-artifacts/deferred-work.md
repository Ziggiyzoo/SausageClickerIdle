
## Deferred from: code review of spec-1-1-project-scaffold (2026-12-12)

- Root `AGENTS.md` Project commands row says integration tests run "locally if the database is installed". The product has no database, so the wording is stale. Agent-context file: the owner updates it.

## Deferred from: code review of spec-1-2-big-number-facade-and-codec (2026-12-14)

- source_spec: `_bmad-output/implementation-artifacts/spec-1-2-big-number-facade-and-codec.md`
  summary: Prove in a production Vite build that `break_infinity.js` default import is the class, not the namespace.
  evidence: `core/big/library.ts` casts the default import for typing only. Nothing in `src/app` imports core yet, so `npm run build` cannot exercise it; Story 1.7 (runtime) is the first story that bundles core. Add a smoke assertion there.
- source_spec: `_bmad-output/implementation-artifacts/spec-1-2-big-number-facade-and-codec.md`
  summary: Decide where NaN is rejected when it enters through `fromNumber`/`fromString`/`div` by zero.
  evidence: `fromNumber(NaN)` returns a NaN Big silently and division by zero returns zero silently (pinned in `big.test.ts`); `isFinite` catches only the NaN case and nothing calls it. Story 1.3 (config validation) and 1.5 (state) are where an input boundary exists; `decodeBig` already never returns NaN.
- source_spec: `_bmad-output/implementation-artifacts/spec-1-2-big-number-facade-and-codec.md`
  summary: Contract round-trip for break_eternity.js is epsilon-only and positive-only.
  evidence: break_eternity's `fromMantissaExponent` perturbs the mantissa by an ulp, so exactness cannot be asserted for it. Zero and negatives are covered for the facade in `codec.test.ts` only.

## Deferred from: code review of spec-1-3-config-schema-data-modules-and-validation (2026-12-14)

- source_spec: `_bmad-output/implementation-artifacts/spec-1-3-config-schema-data-modules-and-validation.md`
  summary: Add upper bounds to config values.
  evidence: Every range is open-ended above, so a huge cost or rate validates. Pick limits once the harness shows real ranges (Epic 3).
- source_spec: `_bmad-output/implementation-artifacts/spec-1-3-config-schema-data-modules-and-validation.md`
  summary: Guard `core/config/fixture.ts` against drifting from `data/balance.ts`.
  evidence: Core tests cannot import `data`, so the fixture copies every balance value by hand. Only its keys are type-checked.

## Deferred from: code review of spec-1-4-seeded-rng-with-named-streams (2026-12-14)

- source_spec: `_bmad-output/implementation-artifacts/spec-1-4-seeded-rng-with-named-streams.md`
  summary: Decide how a save from before a new RNG stream was added restores it.
  evidence: `restoreRng` requires exactly the five known streams and throws on a missing or extra one, and the snapshot carries no version. Story 7.1 (save envelope) and 7.3 (migrations) own the policy, for example deriving a missing stream from the seed. Unverified until a stream is added.
