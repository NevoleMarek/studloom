import { EditorToolbar } from "./editor-toolbar";
import { SEAM_COVERAGE_TARGET, seamCoverage } from "@lego-art/shared";
import { memo, useMemo, useState, type ReactNode } from "react";
import type {
  MosaicResponse,
  TileCatalogEntry,
  TileCatalogResponse,
} from "../lib/mosaic-types";
import type { ImageCropRect } from "../lib/image-crop";
import { IsometricStage } from "./isometric-stage";
import { MosaicStage } from "./mosaic-stage";
import { PieceShape } from "./piece-shape";
import { TileDetailDialog } from "./tile-detail-dialog";

type Projection = "top" | "isometric" | "photo";
type PreviewProps = {
  mosaic: MosaicResponse;
  catalog: TileCatalogResponse;
  source?: { src: string; crop: ImageCropRect };
};

export function MosaicView({
  mosaic,
  catalog,
  source,
  controls,
  children,
}: Omit<PreviewProps, "mosaic"> & {
  mosaic?: MosaicResponse;
  controls?: ReactNode;
  children?: ReactNode;
}) {
  const [view, setView] = useState<{ id: string; projection: Projection }>();
  const projection = view && view.id === mosaic?.id ? view.projection : "top";
  return (
    <>
      <EditorToolbar label="Mosaic controls">
        {mosaic && (
          <div
            className="radio-segments projection-toggle"
            role="group"
            aria-label="Mosaic view"
          >
            {source && (
              <button
                type="button"
                aria-pressed={projection === "photo"}
                className={projection === "photo" ? "selected" : undefined}
                onClick={() => setView({ id: mosaic.id, projection: "photo" })}
              >
                Original crop
              </button>
            )}
            {(["top", "isometric"] as const).map((view) => (
              <button
                key={view}
                type="button"
                aria-pressed={projection === view}
                onClick={() => setView({ id: mosaic.id, projection: view })}
                className={projection === view ? "selected" : undefined}
              >
                {view === "top" ? "Top" : "Isometric"}
              </button>
            ))}
          </div>
        )}
        {controls}
      </EditorToolbar>
      {mosaic ? (
        <MosaicPreview
          key={mosaic.id}
          mosaic={mosaic}
          catalog={catalog}
          source={source}
          projection={projection}
        />
      ) : (
        children
      )}
    </>
  );
}

const MosaicPreview = memo(function MosaicPreview({
  mosaic,
  catalog,
  source,
  projection,
}: PreviewProps & { projection: Projection }) {
  const [selected, setSelected] = useState<string | null>(null);
  const catalogByKey = useMemo(
    () =>
      new Map<string, TileCatalogEntry>(
        [...catalog.entries, ...(mosaic.catalog_entries ?? [])].map((entry) => [
          `${entry.part_id}:${entry.color_id}`,
          entry,
        ]),
      ),
    [catalog, mosaic.catalog_entries],
  );
  const joints = useMemo(
    () => seamCoverage(mosaic, catalogByKey.values()),
    [mosaic, catalogByKey],
  );
  const piece = mosaic.placements.find(
    (placement) => placement.id === selected,
  );
  const entry = piece ? catalogByKey.get(`${piece.p}:${piece.c}`) : undefined;
  const matchingCount = piece
    ? mosaic.placements.filter(
        (placement) => placement.p === piece.p && placement.c === piece.c,
      ).length
    : 0;
  const Stage = projection === "top" ? MosaicStage : IsometricStage;
  return (
    <div className="mosaic-workarea">
      <div className="mosaic-view">
        {joints && (
          <p className="generation-status mx-auto">
            Full rectangular footprints bridge {joints.weakest} of{" "}
            {joints.length} stud edges on the weakest joint.{" "}
            {joints.belowTarget} of {joints.total}{" "}
            {joints.total === 1 ? "joint" : "joints"} below the{" "}
            {SEAM_COVERAGE_TARGET * 100}% target.
          </p>
        )}
        {projection === "photo" && source ? (
          <div className="mosaic-stage">
            <div
              className="mosaic-board comparison-crop"
              style={
                {
                  aspectRatio: mosaic.width / mosaic.height,
                  "--mosaic-aspect": mosaic.width / mosaic.height,
                } as React.CSSProperties
              }
            >
              <img
                alt="Original photo fitted to the mosaic crop"
                src={source.src}
                style={{
                  width: 100 / source.crop.width + "%",
                  height: 100 / source.crop.height + "%",
                  left: (-100 * source.crop.x) / source.crop.width + "%",
                  top: (-100 * source.crop.y) / source.crop.height + "%",
                }}
              />
            </div>
          </div>
        ) : (
          <Stage
            mosaic={mosaic}
            catalogByKey={catalogByKey}
            selected={selected}
            onSelectPlacement={setSelected}
          />
        )}
        <TileDetailDialog
          open={!!piece}
          onOpenChange={(open) => {
            if (!open) setSelected(null);
          }}
          title={entry?.part_name ?? piece?.p ?? "Part"}
        >
          {piece && (
            <div
              className="relative mx-auto w-48 max-w-full overflow-hidden rounded bg-zinc-100 outline-1 -outline-offset-1 outline-black/10"
              style={{ aspectRatio: `${piece.width} / ${piece.height}` }}
            >
              <PieceShape
                entry={entry}
                width={piece.width}
                height={piece.height}
                rotation={piece.rotation}
                heightLdu={piece.height_ldu}
                topConnection={piece.top_connection}
                profile={entry?.shape_profile}
              />
            </div>
          )}
          {piece && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm text-zinc-800 dark:text-zinc-200">
              <dt className="font-medium text-zinc-500">Position</dt>
              <dd>
                ({piece.x + 1}, {piece.y + 1})
              </dd>
              <dt className="font-medium text-zinc-500">Footprint</dt>
              <dd>
                {piece.width} × {piece.height} studs
              </dd>
              <dt className="font-medium text-zinc-500">Height</dt>
              <dd>
                {piece.height_ldu} LDU (
                {piece.height_ldu === 24
                  ? "brick height"
                  : piece.height_ldu === 8
                    ? "plate height"
                    : "piece height"}
                ), base at {piece.z} LDU
              </dd>
              <dt className="font-medium text-zinc-500">Rotation</dt>
              <dd>{piece.rotation}°</dd>
              <dt className="font-medium text-zinc-500">Top</dt>
              <dd>{piece.top_connection === "stud" ? "Studs" : "Flat"}</dd>
              <dt className="font-medium text-zinc-500">Part</dt>
              <dd>{entry?.part_name ?? piece.p}</dd>
              <dt className="font-medium text-zinc-500">Part id</dt>
              <dd className="font-mono text-xs">{piece.p}</dd>
              <dt className="font-medium text-zinc-500">Color</dt>
              <dd>{entry?.color_name ?? `Color ${piece.c}`}</dd>
              <dt className="font-medium text-zinc-500">Color id</dt>
              <dd className="font-mono text-xs">{piece.c}</dd>
              <dt className="font-medium text-zinc-500">
                Pieces of this part/color
              </dt>
              <dd>{matchingCount}</dd>
              {!!entry?.element_ids?.length && (
                <>
                  <dt className="font-medium text-zinc-500">Elements</dt>
                  <dd className="font-mono text-xs">
                    {entry.element_ids.join(", ")}
                  </dd>
                </>
              )}
              {entry?.artwork && (
                <>
                  <dt className="font-medium text-zinc-500">Artwork</dt>
                  <dd className="text-xs break-words">
                    LDraw ·{" "}
                    <a
                      className="underline"
                      href="https://creativecommons.org/licenses/by/4.0/"
                      target="_blank"
                      rel="noreferrer"
                    >
                      {entry.artwork.license}
                    </a>
                    <span className="block">
                      Rendered top view from LDraw geometry.
                    </span>
                    <details className="mt-1">
                      <summary className="cursor-pointer">
                        Artwork sources
                      </summary>
                      <ul className="mt-1 space-y-1">
                        {entry.artwork.sources.map((source) => (
                          <li key={source.path}>
                            <a
                              className="underline"
                              href={`https://library.ldraw.org/library/official/${source.path}`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              {source.path}
                            </a>
                            {source.license !== "CC BY 4.0" && (
                              <span className="block">{source.license}</span>
                            )}
                            {source.author && (
                              <span className="block">
                                {source.author.replace(/^0 Author:\s*/, "")}
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </details>
                  </dd>
                </>
              )}
              {entry?.rgb && (
                <>
                  <dt className="font-medium text-zinc-500">RGB</dt>
                  <dd className="font-mono text-xs">#{entry.rgb}</dd>
                </>
              )}
            </dl>
          )}
        </TileDetailDialog>
      </div>
    </div>
  );
});
