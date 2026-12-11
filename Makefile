# Define each target after the architecture phase (contract: docs/standards/testing.md).
# Until then they fail on purpose: CI must never pass without running tests.
.PHONY: lint unit migrate seed integration

lint unit migrate seed integration:
	@echo "make $@: not configured yet. Define it after the architecture phase." >&2; exit 1
