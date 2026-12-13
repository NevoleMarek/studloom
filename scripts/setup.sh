#!/bin/sh
set -eu

# Lefthook also installs hooks from its dependency postinstall script.
CI=1 LEFTHOOK=0 bun install --frozen-lockfile
test -f .env || cp .env.example .env
if [ -d .git ]; then
  bun x --no-install lefthook install
fi
