import { useEffect, useRef } from "react";
import { getPublicApiUrl } from "../lib/env";
import type {
  MosaicPlacement,
  MosaicResponse,
  TileCatalogEntry,
} from "../lib/mosaic-types";
import { paintArtworkSamples } from "./artwork-samples";
import { pieceFace } from "./piece-face";

function paintSprite(
  piece: MosaicPlacement,
  entry: TileCatalogEntry | undefined,
  scale: number,
  artwork?: HTMLImageElement,
) {
  const sprite = document.createElement("canvas");
  sprite.width = Math.ceil(piece.width * scale);
  sprite.height = Math.ceil(piece.height * scale);
  const ctx = sprite.getContext("2d");
  if (!ctx) return null;
  ctx.scale(sprite.width / piece.width, sprite.height / piece.height);
  const { rotation, width, height } = piece;
  if (rotation === 90 || rotation === 180) ctx.translate(width, 0);
  if (rotation === 270 || rotation === 180) ctx.translate(0, height);
  ctx.rotate((rotation * Math.PI) / 180);
  const {
    face,
    studs,
    color,
    canonicalWidth,
    canonicalHeight,
    surface,
    plateau,
  } = pieceFace(width, height, rotation, entry, piece.top_connection);
  const path = new Path2D(face);
  ctx.fillStyle = color;
  ctx.fill(path, "evenodd");
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#0006";
  ctx.lineWidth = 0.035;
  ctx.stroke(path);
  ctx.save();
  ctx.clip(path, "evenodd");
  if (surface !== "flat" && plateau > 0) {
    const gradient = ctx.createLinearGradient(0, 0, 0, plateau);
    gradient.addColorStop(0, "rgba(0,0,0,.22)");
    if (surface === "curved")
      gradient.addColorStop(0.55, "rgba(255,255,255,.32)");
    gradient.addColorStop(1, "rgba(255,255,255,.12)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canonicalWidth, plateau);
  }
  ctx.strokeStyle = "#0004";
  if (surface !== "flat" && plateau < canonicalHeight) {
    ctx.lineWidth = 0.025;
    ctx.stroke(new Path2D(`M0,${plateau}H${canonicalWidth}`));
  }
  ctx.lineWidth = Math.min(0.16, piece.height_ldu / 200);
  ctx.stroke(new Path2D(`M0,${canonicalHeight - 0.04}H${canonicalWidth}`));
  for (const [x, y] of studs) {
    ctx.beginPath();
    ctx.arc(x + 0.025, y + 0.035, 0.315, 0, 2 * Math.PI);
    ctx.fillStyle = "#0003";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y, 0.3, 0, 2 * Math.PI);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = "#0005";
    ctx.lineWidth = 0.03;
    ctx.stroke();
    ctx.strokeStyle = "#fff6";
    ctx.lineWidth = 0.035;
    ctx.stroke(
      new Path2D(
        `M${x - 0.235},${y + 0.04}A.24,.24 0 0 1 ${x + 0.04},${y - 0.235}`,
      ),
    );
  }
  ctx.restore();
  if (entry?.artwork) {
    let print: CanvasImageSource;
    if (artwork) print = artwork;
    else {
      const samples = document.createElement("canvas");
      paintArtworkSamples(samples, entry.artwork);
      print = samples;
    }
    ctx.drawImage(print, 0, 0, canonicalWidth, canonicalHeight);
  }
  return sprite;
}

export function MosaicTopCanvas({
  mosaic,
  catalogByKey,
}: {
  mosaic: MosaicResponse;
  catalogByKey: Map<string, TileCatalogEntry>;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const batches = new Map<string, MosaicPlacement[]>();
    for (const piece of mosaic.placements) {
      const key = JSON.stringify([
        piece.p,
        piece.c,
        piece.width,
        piece.height,
        piece.rotation,
        piece.height_ldu,
        piece.top_connection,
      ]);
      const batch = batches.get(key);
      if (batch) batch.push(piece);
      else batches.set(key, [piece]);
    }
    const images = new Map<string, HTMLImageElement>();
    const dirtySources = new Set<string>();
    let frame = 0,
      drawnWidth = 0,
      drawnHeight = 0;
    function schedule() {
      if (!frame) frame = requestAnimationFrame(draw);
    }
    function draw() {
      frame = 0;
      const bounds = canvas.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      const ratio = Math.min(
        window.devicePixelRatio || 1,
        Math.sqrt(4_000_000 / (bounds.width * bounds.height)),
      );
      const width = Math.max(1, Math.round(bounds.width * ratio));
      const height = Math.max(1, Math.round(bounds.height * ratio));
      const resized = width !== drawnWidth || height !== drawnHeight;
      if (!resized && !dirtySources.size) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      if (resized) {
        drawnWidth = canvas.width = width;
        drawnHeight = canvas.height = height;
      }
      const sx = width / mosaic.width,
        sy = height / mosaic.height;
      for (const batch of batches.values()) {
        const first = batch[0];
        const entry = catalogByKey.get(`${first.p}:${first.c}`);
        const source = entry?.artwork?.image_url;
        if (!resized && !(source && dirtySources.has(source))) continue;
        let image = source ? images.get(source) : undefined;
        if (source && !image) {
          image = new Image();
          images.set(source, image);
          image.onload = () => {
            dirtySources.add(source);
            schedule();
          };
          image.src = source.startsWith("/")
            ? `${getPublicApiUrl()}${source}`
            : source;
        }
        const sprite = paintSprite(
          first,
          entry,
          Math.max(sx, sy),
          image?.complete && image.naturalWidth ? image : undefined,
        );
        if (!sprite) continue;
        for (const piece of batch) {
          const x = Math.round(piece.x * sx),
            y = Math.round(piece.y * sy);
          const w = Math.round((piece.x + piece.width) * sx) - x;
          const h = Math.round((piece.y + piece.height) * sy) - y;
          if (!resized) ctx.clearRect(x, y, w, h);
          ctx.drawImage(sprite, x, y, w, h);
        }
      }
      dirtySources.clear();
    }
    const observer = new ResizeObserver(schedule);
    observer.observe(canvas);
    schedule();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      for (const image of images.values()) {
        image.onload = null;
        image.removeAttribute("src");
      }
    };
  }, [catalogByKey, mosaic]);
  return (
    <canvas
      aria-hidden="true"
      ref={ref}
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
}
