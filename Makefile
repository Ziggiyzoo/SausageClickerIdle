# Contract: docs/standards/testing.md. There is no database, so migrate and seed are the
# documented no-ops that standard allows; every other target runs real checks.
.PHONY: lint unit migrate seed integration

# Runs every check even if one fails; the sequencing is in scripts/lint.mjs so it is portable.
lint:
	@node scripts/lint.mjs

unit:
	npm test

migrate seed:
	@echo "no database in this product"

# The sim harness is not part of this target: it exits 3 until Story 3.1 builds it, and
# rejoins here then.
integration:
	@node scripts/integration.mjs
