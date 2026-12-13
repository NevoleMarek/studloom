#!/bin/sh
set -eu

git rev-parse --is-inside-work-tree >/dev/null 2>&1 || exit 0

# Use only the checkout's ignore rules, independent of global Git preferences.
ignored=$(git ls-files --cached --ignored --exclude-per-directory=.gitignore)
if [ -n "$ignored" ]; then
  printf 'Tracked paths match repository ignore rules:\n%s\n' "$ignored" >&2
  exit 1
fi
