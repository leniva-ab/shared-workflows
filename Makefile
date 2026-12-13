SHELL := bash
.SHELLFLAGS := -eu -o pipefail -c

.PHONY: lint test

lint:
	actionlint .github/workflows/*.yml
	node scripts/check-pins.mjs .github/workflows/*.yml

test:
	node --test test/*.test.js
