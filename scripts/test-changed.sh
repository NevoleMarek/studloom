#!/bin/sh
# Usage: test-changed.sh [ref] [bun test args]. Runs the tests the changes since the merge base with
# ref (origin/main by default) can reach, uncommitted and untracked files included. Runs every test
# when a file outside the import graph changed, a file was deleted or renamed, ref has no history in
# common with HEAD, or no ref is given and origin/main does not exist.
# `import type` is not followed, and imports across packages only through tsconfig `paths`.
set -eu
run_all() {
  bun run test-web
  exec bun test --parallel "$@"
}

if [ "$#" -eq 0 ] && ! git rev-parse --verify --quiet 'origin/main^{commit}' >/dev/null; then
  echo "test-changed: origin/main does not exist; running every test"
  run_all "$@"
fi
ref=${1:-origin/main}
[ "$#" -eq 0 ] || shift
git rev-parse --verify --quiet "$ref^{commit}" >/dev/null || { echo "test-changed: $ref does not exist" >&2; exit 1; }
if ! base=$(git merge-base HEAD "$ref"); then
  echo "test-changed: $ref has no history in common with HEAD; running every test"
  run_all "$@"
fi
if { git diff --name-only --relative "$base"; git ls-files --others --exclude-standard; } |
  grep -qE '(^|/)(bun\.lock|package\.json|bunfig\.toml|tsconfig[^/]*\.json)$|\.gen\.ts$|^scripts/test-changed\.sh$|^\.github/|^apps/api/(tests/fixtures/|src/domains/(bricklink/data/|generation/worker-entry\.ts$))'; then
  echo "test-changed: a file outside the import graph changed; running every test"
  run_all "$@"
fi
if [ -n "$(git diff --name-only --relative --diff-filter=DR "$base")" ]; then
  echo "test-changed: a file was deleted or renamed; running every test"
  run_all "$@"
fi
# The dependency graph used by Bun does not include Vitest's browser suites.
if { git diff --name-only --relative "$base"; git ls-files --others --exclude-standard; } |
  grep -qE '^(apps/web|packages/shared)/'; then
  bun run test-web
fi
exec bun test --changed="$base" "$@"
