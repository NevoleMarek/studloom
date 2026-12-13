# Contributing to Studloom

Start with the [first mosaic walkthrough](README.md#make-your-first-mosaic). To propose a change, describe the builder's task and where the current workflow gets in the way. Search [existing issues](https://github.com/NevoleMarek/studloom/issues) for the same problem.

## Run the development app

From a Git checkout, use the Bun version pinned in [package.json](package.json). The development tools require that build.

```sh
npm install --global bun@1.4.5-canary.20261120.1
bun run setup
bun run dev
```

Open [the workspace](http://localhost:3000) or [the API docs](http://localhost:8000/docs). Setup creates the root `.env` and installs the pre-push hook in a primary checkout. Vite reloads the UI and Bun watches the API. Restart the dev server after changing `.env`.

For a second checkout, set `APP_PORT=3100` and `PORT=8100` in its `.env`. For Docker, also set `COMPOSE_PROJECT_NAME=studloom-preview`. See [the catalog guide](apps/api/README.md#install-the-full-catalog) for a larger palette.

## Check your change

From the repository root, `bun run check` checks formatting, lint, types, the build and affected tests. Use `bun run e2e` to exercise the app in Chromium. With the development server running, open the [component gallery](http://localhost:3000/gallery) to inspect shared components in both themes.

For generator performance comparisons, run `bun run benchmark` in each checkout on the same machine. The benchmark checks a frozen placement signature and reports median generation time. Run `bun run --cwd apps/api benchmark-generation --help` for custom inputs or timing budgets. For PDF planning, see the [build guide benchmark](apps/web/README.md#build-guide-benchmark).

If a dependency cache has been cleared, rerun `bun run setup`. If changed-test selection needs a different base, pass it to `bun run test-changed <ref>`. For security issues, use [private reporting](SECURITY.md).
