SHELL := bash
.SHELLFLAGS := -eu -o pipefail -c

.PHONY: lint test

lint:
	actionlint $$(find .github/workflows -maxdepth 1 -type f \( -name '*.yml' -o -name '*.yaml' \))
	{ find .github -type f \( -name '*.yml' -o -name '*.yaml' \); \
	  find . \( -path ./.git -o -path ./node_modules \) -prune -o -type f \( -name action.yml -o -name action.yaml \) -print; } \
	  | sort -u | xargs node scripts/check-pins.mjs

test:
	node --test test/*.test.js scripts/*.test.mjs
