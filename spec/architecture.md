# Architecture

## High-level system

```mermaid
flowchart LR
  user[User] --> web[React web app]
  web --> api[Hono API]
  api --> catalog[SQLite catalog or demo entries]
  api --> worker[Generation worker]
  worker --> image[Decode and sample image]
  image --> mapper[Place pieces on stud grid]
  api --> cache[In-memory selections and mosaics]
```

## Responsibilities

| Layer                           | Responsibility                                                                                                                                  |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| **React and Vite (`apps/web`)** | Pages, upload UI, interactive piece selection, calls backend via HTTP                                                                           |
| **Hono on Bun (`apps/api`)**    | Accept bounded uploads, downscale, place supported pieces, return placements and stud ownership                                                 |
| **Catalog**                     | SQLite import of observed part/color pairs, geometry evidence, and placement compatibility; bundled demo entries when no database is configured |

## Data flow

1. User selects an image and an aspect-matched crop in the Image tab, grid dimensions, piece collections, and compatible part/color catalog entries. Image is the first main workspace tab, followed by Mosaic and the buying list. Browse and Selected share the resizable Collections panel; switching tabs preserves the crop and selection without generating.
2. Frontend creates a selection with `POST /v1/mosaics/selections`, then sends original image bytes to `POST /v1/mosaics` with dimensions, `selection_id`, and crop fractions relative to the EXIF-oriented source.
3. API applies EXIF orientation, samples the chosen region directly from the original image, and resizes to baseplate width × height in studs. The browser updates the crop immediately and queues generation after a gesture ends or keyboard edits debounce; obsolete requests cannot replace newer work.
4. **PieceMapper** reserves the grid with supported attachment envelopes from the selection, matching reviewed physical outlines for round, modified, and sloped pieces.
5. Response returns physical placements and a row-major cell-to-placement map; the frontend fits the whole mosaic in view and lets users inspect each piece. The sidebar holds shared settings and becomes a modal Settings drawer on small screens. The Mosaic toolbar contains the fill strategy, repetition limit, and build guide PDF. The Buying List tab shows physical quantities by part number and color and provides the BrickLink export.

Server-side processing is preferred so results are reproducible and heavy work stays off low-end clients.

Generation workers map photos to the selected catalog palette. The API keeps generated mosaics and selections in process memory. See the [API contract](../apps/api/README.md#mosaic-api) for upload limits, mapping rules, and cache lifetime.

## Where to change the mosaic editor

The React feature lives under [apps/web/src/features/mosaic](../apps/web/src/features/mosaic). Its components share catalog and placement types from `lib/mosaic-types.ts`.

| Change                          | Entry point and collaborators                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Browse and select pieces        | [CollectionsExplorer](../apps/web/src/features/mosaic/components/collections-explorer.tsx) connects the dialog to the parent-owned selection. `theme-tree.tsx` handles keyboard navigation and theme search. `use-collection-results.ts` loads, filters and pages results. `use-collection-selection.ts` updates picks and guards bulk changes and undo with the selection revision. The results, tabs, summaries and resize handle render in sibling components. |
| Paint constraints on the board  | [PieceTypeBrush](../apps/web/src/features/mosaic/components/piece-type-brush.tsx) composes the toolbar and board. `use-brush-interaction.ts` handles pointer and keyboard gestures, rectangle selection and undo. `brush-stroke.ts` tracks cells touched during a round stroke. `use-brush-canvas.ts` paints the mask and marks, and `use-brush-cursor.ts` positions the outline.                                                                                 |
| Save or load a project          | [mosaic-project.ts](../apps/web/src/features/mosaic/lib/mosaic-project.ts) reads and writes the versioned file envelope, photo and portable artwork. Both directions use `project-state.ts` to validate settings. `project-catalog.ts` checks saved part/color snapshots and artwork references, and `project-layout.ts` checks placements against the catalog and cell ownership. `project-values.ts` supplies the common validation primitives and limits.      |
| Change guide steps or inventory | [build-guide-plan.ts](../apps/web/src/features/mosaic/components/build-guide-plan.ts) coordinates the planner. `build-guide-index.ts` indexes physical placements and plates, `build-guide-region.ts` defines windows and bounds, `build-guide-batches.ts` groups placements into steps, and `build-guide-inventory.ts` builds inventory rows.                                                                                                                    |
| Change the printed guide        | [build-guide-pdf.ts](../apps/web/src/features/mosaic/components/build-guide-pdf.ts) assembles the book. Its `build-guide-pdf-*` siblings draw the covers, board, board marks, locator, parts and end pages. The page and raster modules provide shared drawing operations.                                                                                                                                                                                        |
| Change the 3D view              | [isometric-geometry.ts](../apps/web/src/features/mosaic/components/isometric-geometry.ts) assembles a scene from placements. `isometric-mesh.ts` builds the physical surfaces, `isometric-projection.ts` maps them to the screen, and `isometric-raster.ts` produces the pixels.                                                                                                                                                                                  |

The neighboring Vitest suites exercise the public components and file format. Use `collections-selection` and `collections-resize` for dialog changes, `piece-type-brush` for painting and `mosaic-project` for file compatibility. Guide planning, PDF drawing and isometric geometry have separate suites. See [VERIFICATION.md](../VERIFICATION.md) for commands.

## Local and Docker

- **Local development:** `bun run dev` starts Vite on port 3000 (`APP_PORT`) and the API on port 8000 (`PORT`). The browser calls the same origin through the Vite proxy.
- **Docker:** [compose.yaml](../compose.yaml) builds the [root Dockerfile](../Dockerfile). Bun serves the API and the static web build together on container port 8080. Compose publishes that service at both host ports on the loopback interface.

## Catalog, mosaic API, and thumbnails (v1)

- **`GET /v1/mosaics/{id}`** returns dimensions (generated grids combine up to 3×3 square baseplates of 32 or 48 studs per side; combined dimensions can reach 144×144 studs, and the read-only demo is 16×16), placements, unique piece count, row-major cells with `placement_id`, and asset metadata. Placement validation requires complete, non-overlapping baseplate coverage.
- **`GET /v1/catalog/parts`** supports paginated search and category/placement-compatibility filters and unions of basic, printed, and inventory-backed theme collections. Geometry eligibility and supported placement are separate; unsupported or unresolved parts remain searchable. `GET /v1/catalog/tiles` remains a tile-only compatibility endpoint.
- **The mosaic viewer** renders placements using catalog colors, footprints, stud metadata, and correctly rotated PNG artwork for verified printed tiles. Optional standalone pipeline assets can use CDN or static storage with immutable, content-addressed URLs and a new `render_revision` when assets change.

## Open points

- Persistence for uploads and sessions.
- Broader attachment and geometry rules beyond rectangular, directly baseplate-attached placements.
- Authentication and rate limits.
