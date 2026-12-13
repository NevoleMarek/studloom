#!/bin/sh
set -eu

# Default: full job — Rebrickable fetch → Parquet → jobs CSV → LeoCAD renders.
# Override with PIPELINE_MODE=demo or PIPELINE_MODE=render (pass through to render-tiles.ts).

OUT="${PIPELINE_OUTPUT_DIR:-/out}"
REV="${PIPELINE_REVISION:-auto}"
DATA="${PIPELINE_DATA_DIR:-/data}"
PARQUET="${PIPELINE_PARQUET:-${DATA}/tiles.parquet}"
JOBS="${PIPELINE_JOBS_CSV:-${DATA}/jobs.csv}"
MODE="${PIPELINE_MODE:-full}"

case "$MODE" in
  demo)
    exec bun /pipeline/render-tiles.ts --output-dir "$OUT" --revision "$REV" --demo "$@"
    ;;
  render)
    exec bun /pipeline/render-tiles.ts "$@"
    ;;
  full)
    mkdir -p "$DATA"
    if [ "${PIPELINE_SKIP_FETCH:-0}" = "1" ]; then
      bun /pipeline/fetch-rebrickable-tiles.ts -o "$PARQUET" --skip-existing
    else
      bun /pipeline/fetch-rebrickable-tiles.ts -o "$PARQUET"
    fi
    bun /pipeline/build-render-jobs-csv.ts --from-parquet "$PARQUET" -o "$JOBS"
    exec bun /pipeline/render-tiles.ts --output-dir "$OUT" --revision "$REV" --jobs-csv "$JOBS" "$@"
    ;;
  *)
    echo "Unknown PIPELINE_MODE=$MODE (use full, demo, or render)" >&2
    exit 1
    ;;
esac
