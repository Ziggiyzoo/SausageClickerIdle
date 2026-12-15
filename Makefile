# Contract: docs/standards/testing.md. There is no database, so migrate and seed are the
# documented no-ops that standard allows; every other target runs real checks.
.PHONY: lint unit migrate seed integration

# Run every check even if one fails, so one run shows every failure.
lint:
	@rc=0; \
	npx tsc --noEmit || rc=$$?; \
	npx eslint . || rc=$$?; \
	npx depcruise src --config .dependency-cruiser.cjs || rc=$$?; \
	npx prettier --check . || rc=$$?; \
	exit $$rc

unit:
	npm test

migrate seed:
	@echo "no database in this product"

# The sim harness is not part of this target: it exits 3 until Story 3.1 builds it, and
# rejoins here then.
integration:
	@node scripts/integration.mjs
