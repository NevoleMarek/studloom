---
name: lego-art-backend
description: Verify changes to Studloom’s API routes, catalog queries or mosaic generation.
---

# Studloom backend verification

Run from the repository root using the Bun version pinned in `package.json`.

1. Install dependencies with `bun ci` from a clean checkout.
2. Run `bun run check` for formatting, lint, types, workspace builds and changed tests.
3. Run `bun run test` for the full suite.
4. Run `bun run e2e` after changes to the UI, routes or API responses.

See [VERIFICATION.md](../../../VERIFICATION.md) for workflow and hook details.
