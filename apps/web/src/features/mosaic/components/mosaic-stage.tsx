import {
  type CSSProperties,
  type KeyboardEvent,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import type { MosaicResponse, TileCatalogEntry } from "../lib/mosaic-types";

import { MosaicTopCanvas } from "./mosaic-top-canvas";
import { PieceShape } from "./piece-shape";

type Props = {
  mosaic: MosaicResponse;
  catalogByKey: Map<string, TileCatalogEntry>;
  selected: string | null;
  onSelectPlacement: (id: string) => void;
};

export function MosaicStage({
  mosaic,
  catalogByKey,
  selected,
  onSelectPlacement,
}: Props) {
  const {
    width,
    height,
    placements,
    cells,
    baseplate_size: baseplateSize,
  } = mosaic;
  // Keep SVGs for small previews and cap the number of placement subtrees.
  const composited = placements.length > 64;
  const ordered = useMemo(
    () =>
      [...placements].sort(
        (a, b) => a.y - b.y || a.x - b.x || a.id.localeCompare(b.id),
      ),
    [placements],
  );
  const byId = useMemo(
    () => new Map(placements.map((piece) => [piece.id, piece])),
    [placements],
  );
  const [focused, setFocused] = useState(ordered[0]?.id);
  const active = byId.get(focused) ?? ordered[0];
  const focusId = active?.id;
  const hintId = useId();
  const activeEntry = active && catalogByKey.get(`${active.p}:${active.c}`);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, id: string) {
    const piece = byId.get(id);
    if (!piece) return;
    let nextId: string | undefined;
    if (event.key === "Home") nextId = ordered[0]?.id;
    else if (event.key === "End") nextId = ordered.at(-1)?.id;
    else {
      const direction = {
        ArrowRight: [1, 0],
        ArrowLeft: [-1, 0],
        ArrowDown: [0, 1],
        ArrowUp: [0, -1],
      }[event.key];
      if (!direction) return;
      let x = piece.x;
      let y = piece.y;
      if (direction[0] > 0) x += piece.width;
      else if (direction[0] < 0) x--;
      if (direction[1] > 0) y += piece.height;
      else if (direction[1] < 0) y--;
      if (x >= 0 && x < width && y >= 0 && y < height)
        nextId = cells[y * width + x]?.placement_id;
    }
    event.preventDefault();
    if (nextId) {
      setFocused(nextId);
      buttons.current.get(nextId)?.focus();
    }
  }
  return (
    <div
      role="group"
      aria-label={`${width} by ${height} stud mosaic`}
      className="mosaic-stage"
    >
      <div
        className="mosaic-board grid shrink-0"
        style={
          {
            "--mosaic-aspect": String(width / height),
            aspectRatio: `${width} / ${height}`,
            backgroundColor: `#${mosaic.baseplate_rgb}`,
            gridTemplateColumns: `repeat(${width}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${height}, minmax(0, 1fr))`,
          } as CSSProperties
        }
      >
        {baseplateSize && (width > baseplateSize || height > baseplateSize) && (
          <svg
            className="baseplate-seams"
            viewBox={`0 0 ${width} ${height}`}
            aria-label="Baseplate boundaries"
            role="img"
            preserveAspectRatio="none"
          >
            {Array.from(
              { length: Math.ceil(width / baseplateSize) - 1 },
              (_, index) => (
                <line
                  key={`x${index}`}
                  x1={(index + 1) * baseplateSize}
                  x2={(index + 1) * baseplateSize}
                  y1={0}
                  y2={height}
                />
              ),
            )}
            {Array.from(
              { length: Math.ceil(height / baseplateSize) - 1 },
              (_, index) => (
                <line
                  key={`y${index}`}
                  y1={(index + 1) * baseplateSize}
                  y2={(index + 1) * baseplateSize}
                  x1={0}
                  x2={width}
                />
              ),
            )}
          </svg>
        )}
        {composited && active ? (
          <>
            <MosaicTopCanvas mosaic={mosaic} catalogByKey={catalogByKey} />
            <button
              type="button"
              className="group absolute inset-0 h-full w-full border-0 bg-transparent p-0 focus-visible:outline-none"
              aria-label={`Piece at column ${active.x + 1}, row ${active.y + 1}, ${active.width} by ${active.height} studs, ${activeEntry?.part_name ?? active.p}, ${activeEntry?.color_name ?? `Color ${active.c}`}`}
              aria-describedby={hintId}
              data-placement-id={active.id}
              onKeyDown={(event) => moveFocus(event, active.id)}
              onClick={(event) => {
                let id = active.id;
                if (event.detail !== 0) {
                  const rect = event.currentTarget.getBoundingClientRect();
                  const x = Math.floor(
                    ((event.clientX - rect.left) * width) / rect.width,
                  );
                  const y = Math.floor(
                    ((event.clientY - rect.top) * height) / rect.height,
                  );
                  if (!(x >= 0 && x < width && y >= 0 && y < height)) return;
                  const owner = cells[y * width + x]?.placement_id;
                  if (!owner || !byId.has(owner)) return;
                  id = owner;
                  setFocused(id);
                }
                event.currentTarget.focus();
                onSelectPlacement(id);
              }}
            >
              <span
                aria-hidden="true"
                className={`mosaic-piece pointer-events-none absolute group-focus-visible:z-10 group-focus-visible:shadow-[inset_0_0_0_2px_black] group-focus-visible:outline-2 group-focus-visible:-outline-offset-4 group-focus-visible:outline-white ${selected === active.id ? "z-10" : ""}`}
                style={{
                  left: `${(100 * active.x) / width}%`,
                  top: `${(100 * active.y) / height}%`,
                  width: `${(100 * active.width) / width}%`,
                  height: `${(100 * active.height) / height}%`,
                }}
              />
            </button>
            <span id={hintId} className="sr-only">
              Use arrow keys to move between pieces, Home and End for the first
              and last piece, and Enter or Space to inspect.
            </span>
          </>
        ) : (
          placements.map((piece) => {
            const entry = catalogByKey.get(`${piece.p}:${piece.c}`);
            return (
              <button
                key={piece.id}
                type="button"
                ref={(node) => {
                  if (node) buttons.current.set(piece.id, node);
                  else buttons.current.delete(piece.id);
                }}
                tabIndex={piece.id === focusId ? 0 : -1}
                onFocus={() => setFocused(piece.id)}
                onKeyDown={(event) => moveFocus(event, piece.id)}
                aria-label={`Piece at column ${piece.x + 1}, row ${piece.y + 1}, ${piece.width} by ${piece.height} studs`}
                onClick={() => onSelectPlacement(piece.id)}
                data-placement-id={piece.id}
                className={`mosaic-piece relative min-h-0 min-w-0 overflow-hidden border-0 bg-transparent p-0 focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-500 ${selected === piece.id ? "z-10 ring-2 ring-blue-500 ring-inset" : ""}`}
                style={{
                  gridColumn: `${piece.x + 1} / span ${piece.width}`,
                  gridRow: `${piece.y + 1} / span ${piece.height}`,
                }}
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
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
