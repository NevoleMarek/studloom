import type { MosaicPlacement, TileCatalogEntry } from "../lib/mosaic-types";
import { getPublicApiUrl } from "../lib/env";
import type { Texture } from "./isometric-geometry";

export async function requiredBytes(
  url: string,
  label: string,
  signal?: AbortSignal,
) {
  const controller = new AbortController();
  const abort = () => controller.abort(signal?.reason);
  signal?.throwIfAborted();
  signal?.addEventListener("abort", abort, { once: true });
  const timeout = setTimeout(
    () =>
      controller.abort(
        new Error(`${label} timed out. Retry the PDF download.`),
      ),
    15_000,
  );
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok)
      throw new Error(`Could not load ${label}. Retry the PDF download.`);
    return await response.arrayBuffer();
  } catch (cause) {
    signal?.throwIfAborted();
    if (controller.signal.aborted) throw controller.signal.reason;
    throw new Error(`Could not load ${label}. Retry the PDF download.`, {
      cause,
    });
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", abort);
  }
}
async function artworkTexture(
  url: string,
  part: string,
  signal: AbortSignal,
): Promise<Texture> {
  const bytes = await requiredBytes(url, `printed artwork for ${part}`, signal);
  signal.throwIfAborted();
  let image: ImageBitmap;
  try {
    image = await createImageBitmap(new Blob([bytes]));
  } catch {
    throw new Error(
      `Could not decode printed artwork for ${part}. Retry the PDF download.`,
    );
  }
  try {
    signal.throwIfAborted();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d");
    if (!context)
      throw new Error("PDF rendering needs browser canvas support.");
    context.drawImage(image, 0, 0);
    const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
    canvas.width = canvas.height = 1;
    return { width: image.width, height: image.height, data };
  } finally {
    image.close();
  }
}

export async function loadGuideArtwork(
  representatives: ReadonlyMap<string, MosaicPlacement>,
  catalog: ReadonlyMap<string, TileCatalogEntry>,
  signal?: AbortSignal,
  onProgress?: (loaded: number, total: number) => void,
) {
  const sources = new Map<string, { part: string; keys: Set<string> }>();
  for (const [key, piece] of representatives) {
    signal?.throwIfAborted();
    const entry = catalog.get(key);
    if (
      !entry ||
      entry.geometry_status !== "verified" ||
      entry.placement_compatibility !== "supported" ||
      !entry.rgb
    )
      throw new Error(
        `Missing verified rendering geometry or color for ${piece.p} / ${piece.c}.`,
      );
    if (entry.decorated && !entry.artwork?.image_url)
      throw new Error(
        `Missing printed artwork for ${piece.p}. Retry the PDF download.`,
      );
    if (entry.artwork) {
      const key = entry.artwork.image_url;
      const url = new URL(key, getPublicApiUrl() + "/").href;
      const source = sources.get(url);
      if (source) source.keys.add(key);
      else sources.set(url, { part: piece.p, keys: new Set([key]) });
    }
  }

  const textures = new Map<string, Texture>();
  if (!sources.size) return textures;
  const controller = new AbortController();
  const abort = () => controller.abort(signal?.reason);
  signal?.throwIfAborted();
  signal?.addEventListener("abort", abort, { once: true });
  const pending = sources.entries();
  let loaded = 0;
  async function worker() {
    try {
      for (const [url, source] of pending) {
        controller.signal.throwIfAborted();
        const texture = await artworkTexture(
          url,
          source.part,
          controller.signal,
        );
        controller.signal.throwIfAborted();
        for (const key of source.keys) textures.set(key, texture);
        onProgress?.(++loaded, sources.size);
      }
    } catch (error) {
      controller.abort(error);
    }
  }
  try {
    onProgress?.(0, sources.size);
    await Promise.all(
      Array.from({ length: Math.min(4, sources.size) }, worker),
    );
    controller.signal.throwIfAborted();
    return textures;
  } finally {
    signal?.removeEventListener("abort", abort);
  }
}
