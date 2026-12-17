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

# The sim harness (`npm run sim`) is not part of this target yet: Story 3.4 wires it into CI
# and rejoins it here.
integration:
	@node scripts/integration.mjs
