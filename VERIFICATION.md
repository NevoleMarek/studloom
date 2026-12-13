# Verification

## When → Run

| When                                                                | Run                                                                |
| ------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Before pushing                                                      | nothing extra: the pre-push hook runs (see Hooks)                  |
| To format and autofix                                               | `bun run fix`                                                      |
| After any change                                                    | `bun run test-changed` (or `bun run test-changed <ref>`)           |
| One native Bun test file or test                                    | `bun test <file>`, `bun test <file> -t "<name>"`                   |
| One web test (from `apps/web`)                                      | `bunx vitest run <file>.vitest.tsx` (optionally add `-t "<name>"`) |
| To run every test                                                   | `bun run test`                                                     |
| Before a pull request                                               | `bun run check`, then `bun run e2e`                                |
| After adding or renaming a route file in `apps/web/src/app/routes/` | `bun run generate`                                                 |
| After changing the UI, the routes or the API responses              | `bun run e2e`                                                      |
| After changing Docker, Compose or the build                         | `bun run up`, open http://localhost:3000, `bun run down`           |
| After changing `apps/web/src/components/ui`                         | `bun run dev`, open http://localhost:3000/gallery                  |

Run `bun run lint` and `bun run fix` from the root. The root tasks use Bun for the main application and ESLint and Prettier for the mosaic editor and its browser benchmark. Those files use React Hooks compiler rules, accessibility checks and Tailwind class sorting. When moving a directory to Bun tooling, check equivalent rule coverage on that directory and land any formatting changes separately. The bundled BrickLink data and provenance files retain their audited bytes and are excluded from code formatting.

Native Bun runs API, pipeline and contract tests. Vitest runs browser tests with jsdom. The changed-test script selects the browser suites for changes to web code or shared contracts.

## Performance checks

Run `bun run benchmark` on both revisions with the pinned Bun on the same machine. It uses the checked-in image and four frozen black and red tile entries at 32×32. It verifies the placement signature in each of five runs and prints the median elapsed milliseconds for generation and signature calculation. Palette loading is timed separately. To enforce a timing budget calibrated on your runner, use `bun run benchmark --max-median-ms 250` with your chosen limit.

For larger workloads, run `bun run --cwd apps/api benchmark-generation --help`. Compare runs with identical image and palette hashes, grid size, copy limit and run count. The [build guide benchmark](apps/web/README.md#build-guide-benchmark) measures PDF planning in the browser.

## CI

[ci.yml](.github/workflows/ci.yml):

| Job            | Runs                                                                            |
| -------------- | ------------------------------------------------------------------------------- |
| lint           | `bun run lint`                                                                  |
| typecheck      | `bun run generate` (fails if `routeTree.gen.ts` changes), `bun run typecheck`   |
| build          | `bun run build` guards gallery modules; CI checks for copied `gallery.html`     |
| test           | `bun run test-changed origin/<base>` on pull requests, `bun run test` on pushes |
| e2e            | `bun run e2e`                                                                   |
| lint-workflows | zizmor on `.github/`                                                            |

zizmor lints the workflows only in CI's `lint-workflows` job; there is no local task.

## Hooks

[lefthook.yml](lefthook.yml) pre-push, in parallel; `bun run setup` installs it:

| Job           | Runs                                           | When the pushed commits touch           |
| ------------- | ---------------------------------------------- | --------------------------------------- |
| format        | `bun fmt --check` on those files               | JS, TS, JSON, CSS, HTML, Markdown, YAML |
| lint          | `bun lint` on those files                      | JS, TS                                  |
| typecheck     | `bun run typecheck`                            | TS                                      |
| mosaic-format | `bun run --cwd apps/web format:editor --check` | Mosaic UI or browser benchmark          |
| mosaic-lint   | `bun run --cwd apps/web lint:editor`           | Mosaic UI or browser benchmark          |

## Troubleshooting

- If `bun lint` or `bun check` is an unknown command → install the pinned Bun from the README.
- Setup installs the locked dependencies and creates a missing local environment file. A primary checkout also installs the pre-push hook. Linked worktrees inherit the primary checkout’s hook.
- If `node_modules` points into a deleted cache after `bun pm cache rm` → run `bun run setup`.
- If `bun patch` fails → set `globalStore = false` in [bunfig.toml](bunfig.toml) while patching.
- If a port is taken → set `APP_PORT`, `PORT`, `E2E_PORT` or `GALLERY_PORT` in `.env`.
- If `origin/main` does not exist (`bun run check` and `bun run test-changed` run every test) → fetch it or pass a ref to `test-changed`: `bun run test-changed <ref>`.
- Stable Bun 1.4.5 supports `bun fmt` and `bun check`. The pinned canary also supplies the required type-aware `bun lint` command. Update the package pin, CI installer and Docker image digest together when changing runtimes.
