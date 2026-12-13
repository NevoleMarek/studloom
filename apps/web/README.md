# Studloom web

React and TypeScript frontend with Vite, TanStack Router and TanStack Query.

Choose a JPEG, PNG or WebP photo, choose a square 32×32 or 48×48 stud baseplate, and select allowed part/color combinations. The editor generates the mosaic automatically. In Collections, choose a Basic family and check a size to select its available regular colors. Browse generation-ready part/color combinations by collection and search the paginated catalog. Selection persists across searches and pages; clear it to build an explicit palette. Selection tokens keep large palettes out of upload URLs. Supported rectangular pieces can span up to 4×4 studs. Copies are unlimited by default; enable the repetition cap to limit each exact part/color across the whole mosaic.

Settings live in the desktop sidebar or the mobile Settings drawer. The main workspace starts with Image for upload and crop, followed by Brush, Mosaic and Buying List for the board and exact physical quantities. Collections contains Browse and Selected; Selected lists the collections you picked from and can clear each collection’s original picks across filters and pages. Copy XML copies the prepared server XML. Incomplete lists open a confirmation dialog and require explicit consent before copying. The separate BrickLink link opens its upload page for manual paste.

The whole mosaic fits the viewer without panning or zooming. Each rectangle represents one physical placement. Select a piece to inspect its footprint, rotation, color, plate or brick height, and unique part/color count. The view shows one baseplate layer with flat tiles and studded plates or bricks. Changing the image clears the result. Dimension, baseplate color, repetition cap, crop, and palette edits keep the previous preview while a new request waits or runs, and invalidate exports until the current result arrives; catalog browsing keeps the result. Uploads are limited to 25 MiB and 16 million pixels; the page result disappears on reload. Server retrieval is temporary and ends on cache eviction or restart.

## Development

Run `bun run setup` and `bun run dev` from the repository root. Vite serves the editor and proxies API requests to the local Bun server. The production server serves both the editor and API from one origin.

## Verify

Run `bun run check` and `bun run e2e` from the repository root. To work on the editor alone, use `bun run test`, `bun run lint:editor`, and `bun run format:editor --check` from this directory.

## Build

Run `bun run build` from the repository root. From `apps/api`, run `WEB_DIST=../web/dist bun dist/index.js` to serve the built application.

## Environment

| Build variable          | Purpose                                                      |
| ----------------------- | ------------------------------------------------------------ |
| `VITE_API_URL`          | API base URL. Defaults to the page origin.                   |
| `VITE_ASSET_BASE_URL`   | Retained for compatibility with the legacy thumbnail helper. |
| `VITE_MOSAIC_THUMB_EXT` | Thumbnail helper extension, defaulting to `svg`.             |

The existing `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_ASSET_BASE_URL`, and `NEXT_PUBLIC_MOSAIC_THUMB_EXT` build variables also work. The corresponding Vite variable takes precedence. The editor uses artwork URLs from the API response. The thumbnail helper settings have no effect on the current editor.

## Build guide benchmark

From this directory, run the following command to measure five built-in mosaics. Append saved `.legoart` projects or API response JSON files to measure generated mosaics with real placements.

```bash
bun scripts/benchmark-build-guide.mjs --top-left
```

The JSON lines report planned PDF pages, including covers, paginated inventories, multi-window previews, optional source photo and paginated artwork credits. The table uses `--top-left` to start every comparison at (0, 0). Omit this flag to use a saved starting stud or the center, as in the app. Planner timings are medians of five calls with an immediate scheduling callback. They exclude loading, audit checks and PDF rendering. The audit uses shared stud edges to count disconnected groups and checks that each step starts against installed work. To compare revisions, run each checkout's script from its `apps/web` directory.

| Mosaic                                | Physical pieces | Exact pairs | Earlier guide pages | Connected guide pages | Lower bound |
| ------------------------------------- | --------------: | ----------: | ------------------: | --------------------: | ----------: |
| 32×32 repeated white tile             |           1,024 |           1 |                  19 |                     4 |           4 |
| 32×64 repeated white tile             |           2,048 |           1 |                  37 |                     4 |           4 |
| 32×32 seven repeating color stripes   |           1,024 |           7 |                  80 |                     9 |           9 |
| 32×32 seven repeating diagonal colors |           1,024 |           7 |                  45 |                    14 |          14 |
| 144×144 repeated white tile           |          20,736 |           1 |                 333 |                    13 |          13 |
| 32×32 generated Basic + Printed       |             333 |         174 |                  58 |                    58 |          41 |
| 48×48 generated Basic + Printed       |             550 |         250 |                  95 |                    88 |          57 |
| 48×48 Big Sur photo, Basic + Printed  |             637 |         129 |                  94 |                    82 |          35 |
| 144×144 generated holed pieces        |           5,184 |           1 |                 195 |                    14 |          14 |
| 144×144 generated Printed             |          11,281 |         254 |                 535 |                   490 |         120 |

The last five examples use saved results from the local catalog. The 32×32 Basic + Printed mosaic kept its page count while removing 27 disconnected steps. The large Printed mosaic dropped from 491 to 446 numbered steps, with 12 previews, five inventory pages, 25 credit pages and two covers in both plans. A separate 144×144 Basic + Printed mosaic contained a piece covering a four-plate junction. Both measured revisions rejected it. The current planner gives each junction piece a dedicated four-plate step.

With the default center start, the 48×48 Big Sur guide went from 95 to 88 planned pages and the large Printed guide from 536 to 482. Every connected-guide row passed the independent connectivity and starting-piece checks at both origins.

On an Apple M5 with Bun 1.4.4, median planner time over five consecutive calls with the top-left start was 3→4 ms for the photograph, 76→108 ms for the large Printed mosaic and 52→38 ms for the repeated 144×144 tiles. These measurements exclude browser scheduling and rendering.

The lower bound includes unavoidable pages. A piece across one seam requires that two-plate window. A four-plate junction piece has a dedicated window. Other windows cover at most two plates. Applying this bound to each part/color pair gives a minimum number of tray slot appearances across the book. Each numbered page supplies six slots. In the seven-color patterns, a connected group can span at most six consecutive columns or diagonal bands. The five built-in examples reach these bounds. The generated mixed examples illustrate the remaining gap between the bounds and the plans.

### Small cleanup pages

If a window contains a build step of one to three pieces, the planner tries ending each tray when the next adjacent piece would need a seventh part/color pair. It keeps this candidate only if both its step count and its number of small steps are at most those of the original plan. One-stud strips use their existing partition directly. Small trays can then take pieces across a shared boundary when both trays stay connected, the recipient fits six pairs and the donor keeps at least four pieces. The planner orders the resulting trays from the chosen starting stud so the builder can enter each tray from installed work.

The comparison below uses the same saved placements and center starting stud on both planners. The first two fixtures use the wide and square crops of the palette benchmark photograph, the Basic parts collection, and stud masks for tile and plate regions. The third uses a 16×12 single-stud scatter pattern with seed 872. The arrows compare the planner before boundary transfers with the planner using boundary transfers.

| Fixture (physical pieces) | Numbered build pages | Pages with 1 / 2 / 3 pieces | Enclosed pockets of 1–3 pieces | Planner time (ms) |
| ------------------------- | -------------------: | --------------------------: | -----------------------------: | ----------------: |
| 96×64 wide (2,915)        |            294 → 294 |            86/22/15 → 7/5/6 |                         86 → 7 |       17.0 → 30.8 |
| 48×48 square (1,515)      |            107 → 106 |            47/15/11 → 0/0/0 |                         63 → 0 |         4.7 → 6.1 |
| 16×12 scatter (192)       |              20 → 20 |               9/3/1 → 0/0/2 |                         10 → 1 |         1.7 → 2.1 |

An enclosed pocket is a group of remaining physical pieces that a build page splits from a larger connected region and that touches no outer board edge. Times are medians of nine calls after a warm-up with the default cooperative scheduler. They include scheduling and exclude PDF rendering.
