# Studloom render pipeline (batch)

Offline container that holds the **LDraw parts library** and uses **LeoCAD** (headless via **Xvfb**) to rasterize single-part models into PNGs, and writes a **`manifest.json`** for the web app.

Renders use **`--orthographic`** and **`--viewpoint top`** by default so tiles look like a **plan (2D top-down)** view, which matches a stud mosaic. Override with e.g. `--viewpoint home` if you need a 3/4 angle for specific parts.

## Prerequisites

- Docker for containerized rendering. Local data preparation uses the Bun version pinned in the root `package.json`, DuckDB and the bundled LDraw palette.

## Rebrickable → Parquet → jobs CSV → renders

This tile thumbnail workflow selects categories whose name contains `"tile"` (case-insensitive), then joins parts, elements, and colors. The [API catalog import](../api/README.md) separately imports the broader historical catalog and classifies geometry and placement support; this Parquet export does not provide that classification.

Rebrickable’s public `colors.csv` no longer includes `LDraw_ColorID`. The fetch step then **infers** LDraw codes from `rgb` and `is_trans` using a bundled **LDraw LDConfig** palette (nearest solid or transparent colour) plus a tiny hex→code override for known Rebrickable values (e.g. black). If Rebrickable restores the column, that column is used instead.

1. **Fetch and consolidate** (downloads four `.csv.gz` from [Rebrickable downloads](https://rebrickable.com/downloads/); writes one Parquet, no long-lived raw quartet unless `--keep-raw`):

   ```bash
   bun install --frozen-lockfile
   cd apps/pipeline
   bun fetch-rebrickable-tiles.ts -o data/rebrickable_tile_elements.parquet
   ```

   Override CDN base with `--base-url` if needed. Use `--skip-existing` to skip when the output file already exists.

2. **Build LeoCAD job list** (unique `part_id` + LDraw colour, drops rows without `ldraw_color_id`):

   ```bash
   bun build-render-jobs-csv.ts \
     --from-parquet data/rebrickable_tile_elements.parquet \
     -o data/render-jobs.csv
   ```

   Add `--include-metadata` to include the first observed Rebrickable color and element ID for each pair in a separate audit CSV. Use the default two-column CSV for rendering.

3. **Render** (see below) with `--jobs-csv data/render-jobs.csv`.

Run both steps after installing dependencies:

`bun fetch-rebrickable-tiles.ts -o data/tiles.parquet && bun build-render-jobs-csv.ts --from-parquet data/tiles.parquet -o data/jobs.csv`

### Hand-written jobs CSV

LeoCAD needs **LDraw** colour codes on the type-1 line.

- **Mode A (recommended):** columns `part_id` (alias `part_num`) and `ldraw_color` (alias `ldraw_color_id`). Example: `part_id,ldraw_color` / `3070b,0` / `3070b,4`.
- **Mode B:** columns `part_id` and Rebrickable `color_id`, plus **`--colors-csv`** pointing at Rebrickable `colors.csv` (same `LDraw_ColorID` handling as API ingest).

Duplicates `(part_id, ldraw_color)` are dropped with a stderr warning.

### Optional: export from API SQLite

If you already built `catalog.db` via the API catalog import, you can export distinct tile pairs with SQL, or materialize Parquet elsewhere and run `build-render-jobs-csv.ts --from-parquet` on that file.

## Build

```bash
docker build -t studloom-pipeline ./apps/pipeline
```

## Run (examples)

The image **entrypoint** runs a small shell driver ([`docker-entrypoint.sh`](docker-entrypoint.sh)).

### Default: full job (fetch → Parquet → jobs CSV → render)

Needs **network** for the Rebrickable download. Mount **`/out`** for PNGs + `manifest.json`, and optionally **`/data`** to cache the Parquet and jobs CSV between runs.

```bash
docker run --rm \
  -v "$(pwd)/pipeline-data:/data" \
  -v "$(pwd)/out:/out" \
  -e PIPELINE_REVISION=my-rev-1 \
  studloom-pipeline
```

Re-use a previous download (skip HTTP when `/data/tiles.parquet` already exists):

```bash
docker run --rm \
  -v "$(pwd)/pipeline-data:/data" \
  -v "$(pwd)/out:/out" \
  -e PIPELINE_SKIP_FETCH=1 \
  studloom-pipeline
```

| Env                   | Default               | Purpose                                                                    |
| --------------------- | --------------------- | -------------------------------------------------------------------------- |
| `PIPELINE_MODE`       | `full`                | `full` = fetch+build+render; `demo` or `render` = see below                |
| `PIPELINE_OUTPUT_DIR` | `/out`                | Render output directory                                                    |
| `PIPELINE_DATA_DIR`   | `/data`               | Parquet + jobs CSV (under `PIPELINE_PARQUET` / `PIPELINE_JOBS_CSV` if set) |
| `PIPELINE_REVISION`   | `auto`                | Manifest `revision`                                                        |
| `PIPELINE_PARQUET`    | `$DATA/tiles.parquet` | Fetch output path                                                          |
| `PIPELINE_JOBS_CSV`   | `$DATA/jobs.csv`      | Generated jobs file                                                        |
| `PIPELINE_SKIP_FETCH` | `0`                   | If `1`, fetch uses `--skip-existing`                                       |

Arguments after the image name are passed to **`render-tiles.ts`** only (e.g. `--width 256 --viewpoint top`).

### Demo (same parts/colors as the web stub)

```bash
docker run --rm \
  -e PIPELINE_MODE=demo \
  -v "$(pwd)/out:/out" \
  -e PIPELINE_REVISION=manual-1 \
  studloom-pipeline
```

### Render-only (your jobs CSV)

```bash
docker run --rm \
  -e PIPELINE_MODE=render \
  -v "$(pwd)/out:/out" \
  -v "$(pwd)/data/render-jobs.csv:/jobs.csv:ro" \
  studloom-pipeline \
  --output-dir /out \
  --revision my-rev-1 \
  --jobs-csv /jobs.csv
```

## Ingest catalog (API)

Follow [Import and use a catalog snapshot](../api/README.md) for the bulk download, LDraw geometry, SQLite catalog, provenance, and API configuration. The catalog accepts measured horizontal envelopes up to 4×4 studs; generated baseplates are square 32×32 or 48×48. Existing snapshots can use the API geometry refresh command to preserve inventory, theme evidence and verified artwork. Keep generated data outside Git. The existing renderer is a tile thumbnail batch; catalog inclusion does not imply a thumbnail exists or that a part is supported by the mosaic mapper.

## Environment

| Variable                         | Used by                              |
| -------------------------------- | ------------------------------------ |
| `LEGO_ART_PUBLIC_ASSET_BASE_URL` | API `asset_base_url` echo (optional) |
| `LEGO_ART_CATALOG_DB`            | API SQLite catalog path              |
| `LEOCAD_BIN`                     | LeoCAD binary (default `leocad`)     |
