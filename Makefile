# Contract: docs/standards/testing.md. Targets not defined yet fail on purpose:
# CI must never pass without running tests. Story 1.1 defines lint, migrate and seed.
.PHONY: lint unit migrate seed integration

lint migrate seed:
	@echo "make $@: not configured yet. Define it after the architecture phase." >&2; exit 1

unit:
	npm test

# Run both even if the first fails, so one run shows every failure. Story 3.4 adds the
# build and smoke test; the sim exits 3 until Story 3.1 builds the harness.
integration:
	@rc=0; \
	npm run sim -- --phase 1 --profile idle,active,baseline --seeds 1-5 --out reports/phase1.json || rc=$$?; \
	npm run test:e2e || rc=$$?; \
	exit $$rc
