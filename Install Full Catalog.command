#!/bin/sh
cd "$(dirname "$0")" || exit 1
export PATH="$PATH:${BUN_INSTALL:-$HOME/.bun}/bin"
if command -v bun >/dev/null 2>&1 && [ -d node_modules ]; then
  bun apps/api/src/domains/ingest/install-cli.ts
  result=$?
else
  echo "Complete the native app setup in README.md, then open this installer again."
  result=1
fi
if [ -t 0 ]; then
  printf 'Press Return to close. '
  read -r answer
fi
exit "$result"
