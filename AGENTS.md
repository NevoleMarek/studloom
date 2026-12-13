# Working in Studloom

Run what [VERIFICATION.md](VERIFICATION.md) lists for your change.

Start with [purpose](spec/purpose.md), [architecture](spec/architecture.md) and [domain rules](spec/domain.md). Run Bun tasks from the repository root with the version in `package.json`.

## API domains

- Keep HTTP routes and domain behavior under `apps/api/src`. Register routes in `apps/api/src/main.ts`. Wire catalog, generation and export dependencies for mosaic routes in `apps/api/src/mosaic-services.ts`.
- Preserve the public mosaic and catalog contracts. Keep shared schemas and types in `packages/shared/src`.
- Exercise SQLite behavior with an isolated SQLite database. Use small representative catalog fixtures so queries, sorting and pagination run through the actual database engine.

## Add a feature (web)

1. Create `apps/web/src/features/<name>/` with `api/` (HTTP requests, following `features/mosaic/lib/mosaic-api.ts`), `hooks/` (TanStack Query) and `components/`.
2. Export what routes need from its `index.ts`.
3. Run `bun run generate` after adding a route file in `apps/web/src/app/routes/`.

## Code

- Follow [apps/web/design-system.md](apps/web/design-system.md) for web UI.
- Never add a `shadcn/no-restyle` contract to `.oxlintrc.json` yourself: propose it with its reason; the user decides.
- Fix the code when lint fails. Turn a rule off only when it truly cannot be met: in `.oxlintrc.json`, for the narrowest file pattern, with a `//` comment giving the reason.
- Don't add a lint override for a new domain or feature.
- Throw `AppError` subclasses from domains; every error response is JSON `{ "detail": ... }`.
- Log error class names only; never log bodies, messages, SQL or parameters.
- Add fields to the request's log line with `addEventFields(c, fields)`.
- Split a domain file when it passes about 300 lines or mixes unrelated work.
- Add a `paths` entry to [tsconfig.base.json](tsconfig.base.json) and to [apps/web/tsconfig.json](apps/web/tsconfig.json) for a new workspace package or alias.

## Tests

- Put tests next to the code as `*.test.ts(x)` for Bun and `*.vitest.ts(x)` for web tests using Vitest and jsdom.
