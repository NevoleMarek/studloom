# Studloom API

Start the [local app](../../README.md#start-on-your-computer), then open the [interactive API reference](http://localhost:8000/docs) for endpoints and schemas. The server also serves [OpenAPI JSON](http://localhost:8000/openapi.json).

## Mosaic API

1. Browse `GET /v1/catalog/parts?compatibility=supported`. A selection key combines the exact part number and Rebrickable color ID, for example `3070b:0`.
2. POST JSON to `/v1/mosaics/selections`. Use `{"allowed":["3070b:0","3024:4"]}` for explicit pairs or `{"all_supported":true,"excluded":["3070b:0"]}` for all compatible pairs except the exclusions. The response has an `id` and `entry_count`. The selection limit is 1 MiB and 100,000 keys.
3. POST JPEG, PNG or WebP bytes to `/v1/mosaics?width=32&height=32&selection_id=<id>` with `Content-Type: application/octet-stream`. HTTP 201 returns the generated mosaic. The upload limit is 25 MiB and 16 million decoded pixels. Legacy callers can send up to 256 repeated `allowed=part_id:color_id` query parameters instead of a selection ID.
4. Retrieve the result with `GET /v1/mosaics/{id}`. Use `GET /v1/mosaics/demo` for a 16×16 example.

Optional generation settings:

| Setting  | Accepted input                                                                                                                                                                                                                                                                                      |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Layout   | `baseplate_size=32` or `48`. Each axis spans one to three baseplates of that size. Without this parameter, use one square 32×32 or 48×48 plate.                                                                                                                                                     |
| Crop     | Supply all of `crop_x`, `crop_y`, `crop_width`, `crop_height` as fractions of the EXIF-oriented photo. Keep the rectangle inside the image and match the mosaic aspect ratio. Omission uses a centered crop.                                                                                        |
| Copies   | `max_copies_per_part=1..20736` caps each exact part/color across rotations. Omit for unlimited copies.                                                                                                                                                                                              |
| Fill     | `fill_strategy` accepts `balanced` (default), `fewer_pieces` or `fewer_1x1_tiles`. The latter counts all 1×1 footprints. A preference can leave the count unchanged.                                                                                                                                |
| Painting | Send multipart fields `image` and optional JSON `piece_type_mask`. The mask’s integer width and height must match the layout. Its `cells` string has one row-major character per stud: 0 for any, 1 for tile, 2 for plate, 3 for brick. Allow up to 128 KiB overhead beyond the image upload limit. |

Each placement must fit both the allowed catalog entries and the painted cells across its reserved rectangle. An impossible layout, invalid crop or mask returns 422. Add smaller parts, loosen the cap or adjust the mask before retrying.

### Placements and retention

Each item in `placements` represents one physical piece. Coordinates and footprints are in studs. The row-major `cells` array maps each stud to its `placement_id`. One piece can own several cells. Outlines and holes can reveal the baseplate within the reserved footprint. `baseplate_rgb` and `color_swatches` give the saved appearance. Buying quantities count placements plus requested extras and exclude baseplates.

The API discards source photos after processing. Each process keeps the latest 32 mosaics and 32 selections in memory. Selections also expire after 30 minutes. Missing or expired IDs return 404. A changed catalog revision returns 409 and requires a new selection. A full generation queue returns 503; retry later.

To restore a project’s layout, POST `width`, `height`, `baseplate_size`, `baseplate_color_id`, `fill_strategy` and the saved `placements` to `/v1/mosaics/restore` (8 MiB maximum). A compatible layout receives a fresh ID. Missing parts or incompatible placements return 422.

### BrickLink export

Under `/v1/mosaics/{id}/`, GET `bricklink` for a mapping report, `bricklink.xml` for a wanted list, or `bricklink-omissions.csv` for unmatched items. POST to the same endpoints to include extras for just that request, for example `{"extras":[{"part_id":"3070b","color_id":0,"quantity":2}]}`. Quantities range from 1 to 99999. The body limit is 8 MiB. XML with omissions requires explicit `?allow_partial=true`.

### Catalog search

Use `/v1/catalog/parts` for observed part/color pairs and `/v1/catalog/designs` for part identities. A design without an observed color has no selection key. The compatibility tile endpoint remains at `/v1/catalog/tiles`. Catalog listings use `offset` and `limit` (default 50, maximum 200). Parts support search, category, family, footprint and compatibility filters. `include_facets=false` skips facet counts.

`/v1/catalog/themes` lists theme IDs and ready-pair counts including descendants. The selection API accepts an optional `collections` array such as `["basic","theme:158"]`. Catalog searches take repeated `collections` parameters. Overlapping collections count a pair once. Omitted or null selection collections mean all; an empty selection array means none. Basic includes supported unprinted pairs. Printed and named-theme collections require verified artwork. Theme membership reflects use in a set. Unsupported parts remain searchable, including designs without reviewed placement geometry. Reviewed nonprinted Basic rectangles can be as large as 2×12 studs.

### Offline starter catalog

Without a configured or locally installed database, the starter supports generation and BrickLink export offline. Its [part/color table](src/domains/catalog/starter.ts) uses set-inventory evidence from the November 17, 2026 Rebrickable snapshot. Swatches use the [reviewed palette](../../spec/palette.md). Set `LEGO_ART_CATALOG_DB` to select an existing SQLite snapshot. `LEGO_ART_PUBLIC_ASSET_BASE_URL` supplies the optional asset base URL in mosaic responses.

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

The import preserves observed part/color pairs, element IDs, relationships and set years. Printed placement requires verified geometry and usable top-face artwork from eligible CC BY 4.0 files. The catalog records a reason when artwork is unavailable.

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
