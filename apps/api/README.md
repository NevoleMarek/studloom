# Studloom API

Bun serves the mosaic, catalog and BrickLink endpoints using Hono. From the repository root, install the pinned Bun version, run `bun install --frozen-lockfile`, and start the API with `bun run --filter @lego-art/api dev`. The API listens on port 8000 by default. The OpenAPI description is available at `/openapi.json`, with interactive documentation at `/docs` and `/redoc`. `GET /health` returns `{"status":"ok"}`.

## Mosaic API

1. Browse `GET /v1/catalog/parts` for compatible part/color pairs.
2. Create a selection with `POST /v1/mosaics/selections`: JSON `{"allowed":["3070b:0","3024:4"]}` selects exact pairs; `{"all_supported":true,"excluded":["3070b:0"]}` selects all supported pairs except the listed keys. The response is HTTP 201 with `{id, entry_count}`. Add `collections` to either selection to combine `"basic"`, `"printed"`, and `"theme:<id>"` with OR semantics, for example `{"collections":["basic","theme:158"],"all_supported":true,"excluded":[]}`. Omitted or `null` collections mean all supported pieces; `[]` means none. Basic includes all existing unprinted supported part/color pairs with usable RGB, across every supported footprint; named themes include only printed/decorated generation-ready pairs. Printed requires verified artwork. Explicit and excluded keys must belong to the selected collections. Empty collections return actionable 422 validation.
3. Send raw JPEG, PNG, or WebP bytes to `POST /v1/mosaics?width=32&height=32&selection_id=<id>` (`Content-Type: application/octet-stream`). The HTTP 201 response contains the generated mosaic and its ID.
4. Retrieve it with `GET /v1/mosaics/{id}` while it remains in this server's memory. `GET /v1/mosaics/demo` provides a 16×16 example.

To reopen a saved generated build, send `width`, `height`, `baseplate_size`, `baseplate_color_id`, `fill_strategy`, and the original `placements` array as JSON to `POST /v1/mosaics/restore` (8 MiB maximum). The API verifies the parts and their geometry against its current catalog and checks that placements cover the board exactly once. HTTP 201 returns a fresh mosaic ID, rebuilt cells, and current catalog metadata. The restored ID supports the same BrickLink endpoints as a generated ID. Unavailable parts or incompatible layouts return HTTP 422.

The BrickLink report (`/v1/mosaics/{id}/bricklink`), wanted list (`bricklink.xml`), and omissions (`bricklink-omissions.csv`) accept GET for placed pieces and POST to include manual extras. The POST body is JSON such as `{"extras":[{"part_id":"3070b","color_id":0,"quantity":2}]}` (8 MiB maximum, quantities from 1 to 99999). Extra quantities apply only to that request. All three exports use the same identity mappings and include extras in the mapped or omitted quantities. XML with omissions requires `?allow_partial=true`.

Selections accept at most 1 MiB of JSON and 100,000 keys. Only existing, supported stud-attached parts with reviewed envelopes and physical profiles with RGB colors can be selected. Printed tiles also require verified opaque top-face artwork. The legacy repeated `allowed=part_id:color_id` upload query remains available for at most 256 keys; send either `allowed` or `selection_id`.

Optional piece-type painting uses `multipart/form-data` on the same generation endpoint: send the original image in the file field `image` and JSON text in `piece_type_mask`, for example `{"width":32,"height":32,"cells":"..."}`. Width and height must be JSON integers matching the mosaic, and `cells` must contain exactly width × height row-major characters: `0` Any, `1` Tile, `2` Plate, `3` Brick, at most 20,736 cells. Query selection, crop, baseplate, and repetition-cap parameters remain the same. Multipart requests may contain one image and one optional mask; the complete body is limited to 25 MiB plus 128 KiB, while the image itself retains its separate 25 MiB limit. Malformed masks or forms return 422.

Painted cells constrain every stud of a placement's exclusive rectangular attachment envelope, including holes and exposed corners. Tiles include tile, round-tile, and modified-tile catalog families; plates and bricks follow their corresponding families. Printed parts keep their physical family's type, and nominal height does not determine type. Slopes, curved slopes, and entries without a known family can only fill Any cells. A part may cross Any cells and cells of its own type, but never another painted type. These hard constraints filter candidates before the existing color scoring. Missing types or impossible painted coverage return actionable 422 errors; select suitable smaller parts, erase regions, or adjust the repetition cap. Omitting the mask or sending all Any retains normal generation behavior.

Uploads are limited to 25 MiB and 16 million decoded pixels. Generated mosaics combine 1–3 baseplates per axis, all either 32×32 or 48×48 studs. Supply `baseplate_size=32|48`; `width` and `height` are the combined stud dimensions, each exactly 1, 2 or 3 times that size (at most 144×144 studs). Omitting `baseplate_size` preserves the legacy square 32×32 or 48×48 dimension contract. Other layouts return 422. Responses retain `baseplate_size` for drawing physical boundaries; these boundaries do not partition placement or inventory. Processing applies EXIF orientation, resamples with Lanczos, and composites transparency onto white. Optional upload query parameters `crop_x`, `crop_y`, `crop_width`, and `crop_height` select a region matching the combined mosaic aspect ratio before resampling. Supply all four as finite fractions of the EXIF-oriented image's corresponding axis: `(0, 0)` is top left, dimensions must be positive, and the region must stay inside the image and match `width / height` in oriented source pixels. Pixel rounding is tolerated up to half a pixel per dimension and at most 1% aspect error; the sampling box is inscribed to preserve the exact target aspect. For example, the right half of a 2:1 landscape image is `crop_x=0.5&crop_y=0&crop_width=0.5&crop_height=1`. Invalid crops return 422. Omission selects the largest centered region with the target aspect ratio. The same crop applies to stud and detailed artwork sampling. For printed tiles and shaped pieces, matching compares a 4×4 RGB sample grid per stud against the uploaded image at the same resolution, including all four rotations. Plain rectangular solid palettes retain stud-resolution matching. Shaped pieces compare their material color and exposed baseplate within the reserved envelope. Balanced placement ranks each footprint by mean squared RGB error, then prefers larger footprints and stable catalog order, without dithering. Coverage backtracking can revise choices; the result is not a global color-error optimum. Impossible or overly costly coverage returns 422; select smaller pieces or dimensions.

The optional upload query parameter `fill_strategy` accepts `balanced` (default), `fewer_pieces` or `fewer_1x1_tiles`. The response records the requested strategy. The two count preferences compare a second bounded layout search with Balanced. They keep a new layout only when it reduces the requested count and adds at most 300 to the board-wide mean squared RGB distance per sample (100 per channel on average). The `fewer_1x1_tiles` preference counts every physical piece with a 1×1 footprint, including tiles, plates, and bricks. Counts can stay the same if the selected pieces, colors or painted constraints leave little room to improve.

Add optional `max_copies_per_part=1..20736` to the upload query to cap physical placements of each exact part number and color across the whole mosaic. Omit it for unlimited copies. Rotations share the count; different colors and printed identities each have their own count. Invalid caps return 422. Insufficient coverage capacity or a bounded search that finds no complete layout returns actionable 422; increase the cap or add combinations. No partial mosaic is returned.

### Placements and retention

`placements[]` contains `{id, p, c, x, y, width, height, rotation, z, height_ldu, top_connection}`. Coordinates and footprints are in studs; rotation is 0°, 90°, 180°, or 270° for printed artwork and shaped pieces; plain rectangular parts use 0° or 90°. Placements reserve rectangular envelopes without gaps or overlaps. Physical outlines and true holes expose the baseplate within an envelope. Every piece attaches directly to the baseplate at `z=0`; reviewed nominal heights (including 8, 16, and 24 LDU) allow relief in one layer. Responses declare `coverage="reserved-envelope"`. With a physical `baseplate_color_id`, `baseplate_rgb` gives its effective catalog RGB. Omitting the color ID uses neutral `F4F4F5`. Fresh generation also returns `color_swatches`, a map from Rebrickable color ID to effective RGB for refreshing selected parts and manual extras. Catalog `shape_profile` contains the canonical outline, holes, top stud centers, and surface profile in stud units. There is no stacking or automatic placement of unreviewed shapes.

Row-major `cells[]` contains `{p, c, placement_id}` for each stud. Several cells may belong to one placement. `piece_count` counts physical placements, and `catalog_entries` contains the distinct catalog records used by them.

Generation uses a pool of two worker threads. Up to eight requests wait for a worker. A full queue returns HTTP 503 and callers can retry later. Photos are discarded after processing. Only the latest 32 generated mosaics and 32 selections are retained per server process; selections also expire after 30 minutes. Restarts clear both caches. Missing mosaics or expired selections return 404. Selection tokens bind their collections and catalog revision, and resolve part/color keys again at upload time. A changed revision returns 409 and requires a new selection. The legacy upload query accepts repeated `collections`; collections supplied with a token must match it. This is temporary local storage, without cross-process sharing or saved uploads.

### Catalog search

`GET /v1/catalog/parts` returns `{revision, entries, total, offset, limit, families, sizes}`. Each family has `{key, label, ready_count}`; counts honor the current search and collection filters before the active family filter. Use `q`, `category_id`, `brick_family`, repeated `collections=basic|printed|theme:<id>`, `footprint_size`, `include_facets`, and `compatibility=supported|unsupported|review`; `limit` defaults to 50 (maximum 200), and `offset` defaults to 0. Entries retain part/color IDs, names, element IDs, observed set years, evidence, geometry status, and placement compatibility. `GET /v1/catalog/tiles` remains a tile-only compatibility endpoint.

`GET /v1/catalog/designs` browses part identities with `q`, `unpaired`, `limit`, and `offset`. Set `unpaired=true` to find designs without a known observed color in this snapshot. The response reports matching `total` and snapshot-wide `total_designs`; entries contain identity, category, geometry, and observed color counts. These design records have no color key and cannot be selected for generation.

`GET /v1/catalog/themes` returns the full imported theme hierarchy with parent IDs, breadcrumb paths, and counts of generation-ready exact part/color pairs including descendants. The response includes the same `color_swatches` used for generation and the baseplate picker. Named theme collections and their counts include only generation-ready printed/decorated pairs. Theme association means **used in sets**: inventory → set → theme evidence establishes observed use, not exclusive ownership or availability. Basic includes all generation-ready unprinted pairs, without a footprint restriction. Search, category, and decorated filters intersect the selected collections; `collections=basic&decorated=true` is empty. All inventory versions and spare rows can establish membership; quantities do not affect selection. Overlapping themes and collections count each pair once. Unknown theme IDs return 422; themes with no ready pieces remain visible.

Size eligibility uses explicitly mapped LDraw geometry with a horizontal envelope at most 80×80 LDU (4×4 studs), with no height cap. Unmapped, unresolved, and unsupported parts remain searchable. A size-eligible part is selectable only when its attachment envelope and physical profile are supported. Catalog coverage describes the imported snapshot, not every part ever manufactured or current availability.

### Environment

| Variable                         | Purpose                                                                                                   |
| -------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `LEGO_ART_PUBLIC_ASSET_BASE_URL` | Optional echo in `asset_base_url` on mosaic JSON                                                          |
| `LEGO_ART_CATALOG_DB`            | Path to an existing catalog SQLite snapshot. Unset uses the local installation or offline starter catalog |

### Offline starter catalog

With no configured or locally installed catalog, the API can generate a mosaic and export its BrickLink wanted list offline. The starter selection includes smooth tiles (1×1, 1×2 and 2×2), 1×1 round tiles, and 1×1 and 1×2 plates and bricks. The 1×1 square tile spans all 21 colors.

The [starter table](src/domains/catalog/starter.ts) lists colors separately for each design. Each listed pair was checked against set-inventory evidence in the 2026-11-17 Rebrickable snapshot. Color IDs and swatches follow the [palette audit](../../spec/palette.md). Dimensions and top connections use the same reviewed part contracts as the catalog importer. The starter ships these selected facts without bulk inventory files, set contents, or artwork. A larger catalog can be built from [Rebrickable downloads](https://rebrickable.com/downloads/).

## Install the full catalog

Install the [pinned Bun version](../../CONTRIBUTING.md#run-the-development-app) and run `bun run setup` from the repository root. The installer runs independently of the app. Open **Install Full Catalog.command** on macOS or **Install Full Catalog.cmd** on Windows in the project folder. On Linux, select **Run in Terminal** for the executable `Install Full Catalog.command` in a file manager that supports shell scripts. The installer needs an internet connection and write access to the project folder.

Save your current project before starting. The progress window shows the download, extraction and import stages. Leave it open until it reports the installation path. The import alone took about seven minutes in the [recorded snapshot](../pipeline/data/catalog-snapshot-2026-11-16.json). If you run the app with Bun, restart it after installation and reopen Collections. If you have set `LEGO_ART_CATALOG_DB` in your environment or `.env`, that setting takes priority. Remove it to use the installed catalog.

Each installation creates a fresh snapshot in `.local-catalog/` under the project folder. It activates the new database only after the import finishes. If installation fails, read the error in the window, correct the problem and reopen the installer. To return to the bundled catalog, remove `.local-catalog/current.json`, clear any explicit database setting and restart. You can remove unused snapshot folders after stopping the app. Docker users can mount the installed database using the [Compose catalog configuration](../../README.md#use-a-full-catalog-with-docker).

## Import and use a catalog snapshot

From `apps/api`, download a bulk snapshot and LDraw library into a user cache, build the catalog, and start the API with it:

```bash
catalog_snapshot="${XDG_CACHE_HOME:-$HOME/.cache}/studloom/catalog"
bun run ingest-rebrickable \
  --download --download-ldraw \
  --csv-dir "$catalog_snapshot" \
  --output-db "$catalog_snapshot/catalog.sqlite"
export LEGO_ART_CATALOG_DB="$catalog_snapshot/catalog.sqlite"
bun run dev
```

The import combines observed inventory pairs with element mappings, preserving historical and printed part identities, multiple element IDs, relationships, and observed set years. A printed identity can inherit a reviewed flat tile footprint through its unique `P` relationship. Placement additionally requires an unambiguous explicit LDraw mapping, an identical geometry envelope, and opaque top-plane polygons from files explicitly licensed CC BY 4.0. Texture maps, side decoration, transparent base colors, and unresolved artwork remain unavailable with a reason. Imported top views use the fixed camera basis x-right, z-up; PNGs and spatial samples share that orientation. It never creates a part/color cross product. All imported identities remain available for review; only explicitly mapped parts with reviewed attachment contracts receive placement support.

To add themes without recomputing geometry or artwork, create a **new** database copy from matching bulk snapshots:

```bash
bun run enrich-themes \
  --source-db /path/to/catalog.sqlite --output-db /path/to/catalog-with-themes.sqlite \
  --csv-dir /path/to/snapshot --revision catalog-with-themes-v2
```

The enrichment reads `themes`, `sets`, `inventories`, and `inventory_parts` CSVs, preserves the source database and its provenance, records checksums, and writes a new catalog revision atomically. The output must not already exist. Fresh imports also include themes when `themes.csv[.gz]` and its evidence files are present.

To expand an existing catalog to the current geometry limit while preserving its inventory, themes and already verified artwork, write a new copy:

```bash
bun run refresh-geometry \
  --source-db /path/to/catalog-with-themes.sqlite \
  --output-db /path/to/catalog-4x4.sqlite \
  --revision catalog-4x4-v3 \
  --ldraw-dir /path/to/ldraw --colors-csv /path/to/snapshot/colors.csv.gz
```

The refresh reuses measured envelopes, verifies reviewed regular models and newly eligible printed derivatives, retains source evidence, and changes the catalog revision so old selection tokens require renewal. Colors must match the source snapshot. The output must not exist. The 2026-11-16 snapshot supplies regular 1×4, 2×4 and 4×4 additions; it contains no reviewed regular 3×4 model or explicitly mapped 4×4 print. Missing models remain unavailable.

For an existing local snapshot, omit both download flags and pass `--ldraw-dir /path/to/ldraw`. The importer accepts `.csv` or `.csv.gz`. Required files are `part_categories`, `parts`, `colors`, and `elements`; `inventory_parts`, `inventories`, `sets`, and `part_relationships` add inventory evidence, years, and relationships. `--mapping-csv` accepts `part_id,ldraw_part_id` mappings for geometry classification; a mapping alone does not grant placement support. `--revision` sets the revision instead of the default UTC timestamp. See the [CLI source](src/domains/ingest/ingest-cli.ts).

Downloads record URLs, timestamps, and SHA-256 hashes in `snapshot.json` and reuse files only when their checksums match. Use a new snapshot directory to fetch newer source data. The database `sources` table retains imported CSV hashes and referenced LDraw file hashes, authors, and license headers. `catalog.coverage.json` beside `catalog.sqlite` reports coverage and compatibility counts.

The [2026-11-16 import record](../pipeline/data/catalog-snapshot-2026-11-16.json) contains public source URLs, hashes, timestamps, coverage counts, and measured import resource use. Candidate bounds and inherited print geometry remain distinct from approved placement support.

`GET /v1/catalog/parts?decorated=true` searches printed identities; verified artwork appears first in catalog results. Entries include an immutable, content-hashed PNG URL, spatial samples, and source-file attribution. The PNG endpoint returns 404 if its content hash is unavailable in the configured catalog.

Keep snapshots and generated databases outside Git. The manifest records that Rebrickable redistribution rights are unverified; importing locally does not establish rights to publish its data or images. Preserve the recorded LDraw attribution and per-file licenses when distributing derived assets.
