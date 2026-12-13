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

## Find the code

| To change                                           | Start here                             |
| --------------------------------------------------- | -------------------------------------- |
| Mosaic workspace, project files and browser exports | [Web app](apps/web)                    |
| HTTP endpoints, catalog and generation              | [API](apps/api)                        |
| Request and response types                          | [Shared contracts](packages/shared)    |
| Offline part thumbnails                             | [Pipeline](apps/pipeline)              |
| Placement, palette and buying-list rules            | [Domain specification](spec/domain.md) |

Read the [repository instructions](AGENTS.md) and [architecture](spec/architecture.md) for the affected layer.

## Submit a pull request

1. Keep the change focused on one user-visible outcome. Include a small reproduction for a bug and cover the behavior where it can fail.
2. Run `bun run test-changed` while iterating. Before opening the PR, run `bun run check` and `bun run e2e`. See [verification](VERIFICATION.md) for UI, route and Docker checks.
3. Describe what changed and how you checked it. For UI changes, show the result using a photo you can share.

Use the [private reporting instructions](SECURITY.md) for security issues.
