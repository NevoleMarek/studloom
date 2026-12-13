import {
  type CSSProperties,
  type KeyboardEvent,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { getPublicApiUrl } from "../lib/env";
import type { MosaicResponse, TileCatalogEntry } from "../lib/mosaic-types";
import {
  buildIsometricScene,
  fitIsometric,
  rasterizeIsometric,
  type Texture,
} from "./isometric-geometry";

type Props = {
  mosaic: MosaicResponse;
  catalogByKey: Map<string, TileCatalogEntry>;
  selected: string | null;
  onSelectPlacement: (id: string) => void;
};

export function IsometricStage({
  mosaic,
  catalogByKey,
  selected,
  onSelectPlacement,
}: Props) {
  const scene = useMemo(
    () => buildIsometricScene(mosaic, catalogByKey),
    [mosaic, catalogByKey],
  );
  const ordered = useMemo(
    () =>
      [...mosaic.placements].sort(
        (a, b) => a.y - b.y || a.x - b.x || a.id.localeCompare(b.id),
      ),
    [mosaic],
  );
  const byId = useMemo(
    () => new Map(mosaic.placements.map((piece) => [piece.id, piece])),
    [mosaic],
  );
  const [activeId, setActiveId] = useState(ordered[0]?.id);
  const active = byId.get(activeId) ?? ordered[0];
  const [hasFocus, setHasFocus] = useState(false);
  const hintId = useId();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const frameRef = useRef<ReturnType<typeof rasterizeIsometric> | null>(null);
  const [frameVersion, setFrameVersion] = useState(0);
  const bounds = scene.bounds;
  const aspect = (bounds.maxX - bounds.minX) / (bounds.maxY - bounds.minY);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    // ResizeObserver is absent in static/nonvisual renderers; the accessible board remains usable.
    if (typeof ResizeObserver === "undefined") return;
    let disposed = false;
    let request = 0;
    const textures = new Map<string, Texture>();
    let textureVersion = 0;
    let renderedWidth = 0,
      renderedHeight = 0,
      renderedTextureVersion = -1;
    function updateTexture(source: string, texture: Texture) {
      const previous = textures.get(source);
      if (
        previous?.width === texture.width &&
        previous.height === texture.height &&
        previous.data.every((value, i) => value === texture.data[i])
      )
        return;
      textures.set(source, texture);
      textureVersion++;
    }
    function renderFrame() {
      if (disposed || !canvas) return;
      const cssWidth = canvas.clientWidth,
        cssHeight = canvas.clientHeight;
      if (!cssWidth || !cssHeight) return;
      const ratio = Math.min(
        window.devicePixelRatio || 1,
        1.5,
        Math.sqrt(1_600_000 / (cssWidth * cssHeight)),
      );
      const width = Math.max(1, Math.round(cssWidth * ratio)),
        height = Math.max(1, Math.round(cssHeight * ratio));
      // Canvas attribute writes can themselves trigger ResizeObserver. Only changed
      // pixel dimensions or texture content require another full-board raster.
      if (
        width === renderedWidth &&
        height === renderedHeight &&
        textureVersion === renderedTextureVersion
      )
        return;
      const context = canvas.getContext("2d");
      if (!context) return;
      const frame = rasterizeIsometric(scene, width, height, textures);
      canvas.width = width;
      canvas.height = height;
      frameRef.current = frame;
      renderedWidth = width;
      renderedHeight = height;
      renderedTextureVersion = textureVersion;
      setFrameVersion((version) => version + 1);
    }
    function schedule() {
      cancelAnimationFrame(request);
      request = requestAnimationFrame(renderFrame);
    }
    const observer = new ResizeObserver(schedule);
    observer.observe(canvas);
    schedule();
    const sources = new Map<string, TileCatalogEntry>();
    for (const piece of mosaic.placements) {
      const entry = catalogByKey.get(`${piece.p}:${piece.c}`);
      if (entry?.artwork) sources.set(entry.artwork.image_url, entry);
    }
    const images = new Set<HTMLImageElement>();
    const textureFit = fitIsometric(
      scene.bounds,
      Math.max(1, canvas.clientWidth) * 1.5,
      Math.max(1, canvas.clientHeight) * 1.5,
    );
    for (const [source, entry] of sources) {
      const artwork = entry.artwork!;
      // Catalog samples keep prints visible while loading or if their asset is unavailable.
      if (
        artwork.samples.length ===
        artwork.sample_width * artwork.sample_height
      ) {
        const data = new Uint8ClampedArray(artwork.samples.length * 4);
        artwork.samples.forEach((rgb, i) => {
          for (let c = 0; c < 3; c++)
            data[i * 4 + c] = parseInt(rgb.slice(c * 2, c * 2 + 2), 16);
          data[i * 4 + 3] = 255;
        });
        updateTexture(source, {
          width: artwork.sample_width,
          height: artwork.sample_height,
          data,
        });
      }
      const image = new Image();
      images.add(image);
      image.crossOrigin = "anonymous";
      function finished() {
        image.onload = null;
        image.onerror = null;
        images.delete(image);
        // Coalesce asset arrivals into one redraw instead of rerasterizing per print.
        if (
          !disposed &&
          images.size === 0 &&
          textureVersion !== renderedTextureVersion
        )
          schedule();
      }
      image.onerror = finished;
      image.onload = () => {
        if (disposed) return;
        const surface = document.createElement("canvas");
        const target = Math.max(
          16,
          Math.min(
            512,
            Math.ceil(
              Math.max(artwork.width, artwork.height) * textureFit.scale * 2,
            ),
          ),
        );
        const scale = Math.min(
          1,
          target / Math.max(image.naturalWidth, image.naturalHeight),
        );
        surface.width = Math.max(1, Math.round(image.naturalWidth * scale));
        surface.height = Math.max(1, Math.round(image.naturalHeight * scale));
        const context = surface.getContext("2d", { willReadFrequently: true });
        if (context) {
          try {
            context.drawImage(image, 0, 0, surface.width, surface.height);
            updateTexture(source, {
              width: surface.width,
              height: surface.height,
              data: context.getImageData(0, 0, surface.width, surface.height)
                .data,
            });
          } catch {
            // Cross-origin providers without CORS retain the catalog sample texture.
          }
        }
        finished();
      };
      image.src = source.startsWith("/")
        ? `${getPublicApiUrl()}${source}`
        : source;
    }
    return () => {
      disposed = true;
      observer.disconnect();
      cancelAnimationFrame(request);
      for (const image of images) {
        image.onload = null;
        image.onerror = null;
        image.removeAttribute("src");
      }
      images.clear();
    };
  }, [scene, mosaic, catalogByKey]);

  useEffect(() => {
    const canvas = canvasRef.current,
      frame = frameRef.current;
    if (!canvas || !frame) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    const highlighted = selected ?? (hasFocus ? active?.id : undefined);
    const owner = highlighted
      ? mosaic.placements.findIndex((p) => p.id === highlighted) + 1
      : -1;
    const pixels = new Uint8ClampedArray(frame.pixels);
    if (owner > 0)
      for (let y = 1; y < frame.height - 1; y++)
        for (let x = 1; x < frame.width - 1; x++) {
          const i = y * frame.width + x;
          if (
            frame.owners[i] !== owner ||
            (frame.owners[i - 1] === owner &&
              frame.owners[i + 1] === owner &&
              frame.owners[i - frame.width] === owner &&
              frame.owners[i + frame.width] === owner)
          )
            continue;
          const p = i * 4;
          pixels[p] = 37;
          pixels[p + 1] = 99;
          pixels[p + 2] = 235;
          pixels[p + 3] = 255;
        }
    context.putImageData(
      new ImageData(pixels, frame.width, frame.height),
      0,
      0,
    );
  }, [frameVersion, active?.id, hasFocus, selected, mosaic]);

  function move(event: KeyboardEvent<HTMLButtonElement>) {
    if (!active) return;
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
      const x = active.x + (direction[0] > 0 ? active.width : direction[0]);
      const y = active.y + (direction[1] > 0 ? active.height : direction[1]);
      if (x >= 0 && x < mosaic.width && y >= 0 && y < mosaic.height)
        nextId = mosaic.cells[y * mosaic.width + x]?.placement_id;
    }
    event.preventDefault();
    if (nextId) setActiveId(nextId);
  }

  return (
    <div
      className="mosaic-stage"
      role="group"
      aria-label={`${mosaic.width} by ${mosaic.height} stud mosaic`}
    >
      <button
        ref={buttonRef}
        type="button"
        className="isometric-board relative block shrink-0 border-0 bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
        style={
          {
            "--mosaic-aspect": String(aspect),
            aspectRatio: String(aspect),
          } as CSSProperties
        }
        aria-label={
          active
            ? `Piece at column ${active.x + 1}, row ${active.y + 1}, ${active.width} by ${active.height} studs`
            : "Empty mosaic"
        }
        aria-describedby={hintId}
        data-placement-id={active?.id}
        onFocus={() => setHasFocus(true)}
        onBlur={() => setHasFocus(false)}
        onKeyDown={move}
        onClick={(event) => {
          if (event.detail === 0) {
            if (active) onSelectPlacement(active.id);
            return;
          }
          const canvas = canvasRef.current,
            frame = frameRef.current;
          if (!canvas || !frame) return;
          const rect = canvas.getBoundingClientRect();
          const x = Math.floor(
            ((event.clientX - rect.left) * frame.width) / rect.width,
          );
          const y = Math.floor(
            ((event.clientY - rect.top) * frame.height) / rect.height,
          );
          if (x < 0 || x >= frame.width || y < 0 || y >= frame.height) return;
          const piece =
            mosaic.placements[frame.owners[y * frame.width + x] - 1];
          if (piece) {
            setActiveId(piece.id);
            buttonRef.current?.focus();
            onSelectPlacement(piece.id);
          }
        }}
      >
        <canvas
          ref={canvasRef}
          className="pointer-events-none block h-full w-full"
          aria-hidden="true"
        />
      </button>
      <span id={hintId} className="sr-only">
        Isometric mosaic. Use arrow keys to move between pieces, Home and End
        for the first and last piece, and Enter or Space to inspect.
      </span>
    </div>
  );
}
