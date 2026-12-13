import { afterEach, expect, it, vi } from "vitest";
import type { MosaicPlacement, TileCatalogEntry } from "../lib/mosaic-types";
import { loadGuideArtwork } from "./build-guide-artwork";

function printedPieces(urls: (string | null)[]) {
  const representatives = new Map<string, MosaicPlacement>();
  const catalog = new Map<string, TileCatalogEntry>();
  urls.forEach((url, index) => {
    const part = `print-${index}`;
    const key = `${part}:15`;
    representatives.set(key, { p: part, c: 15 } as MosaicPlacement);
    catalog.set(key, {
      part_id: part,
      color_id: 15,
      geometry_status: "verified",
      placement_compatibility: "supported",
      rgb: "FFFFFF",
      decorated: true,
      artwork: url && { image_url: url },
    } as TileCatalogEntry);
  });
  return [representatives, catalog] as const;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it("loads distinct artwork concurrently within the decode limit and shares pixels across equivalent URLs", async () => {
  const urls = Array.from({ length: 12 }, (_, n) => `/print-${n}.png`);
  const pieces = printedPieces([...urls, "./print-0.png"]);
  const fetchImage = vi.fn(async () => new Response(new Uint8Array([1])));
  vi.stubGlobal("fetch", fetchImage);
  let active = 0,
    peak = 0;
  const gate = Promise.withResolvers<void>();
  const decoding = Promise.withResolvers<void>();
  const close = vi.fn();
  vi.stubGlobal("createImageBitmap", async () => {
    peak = Math.max(peak, ++active);
    if (active === fetchImage.mock.calls.length) decoding.resolve();
    await gate.promise;
    active--;
    return { width: 1, height: 1, close };
  });
  const pixels = Uint8ClampedArray.of(32, 64, 128, 255);
  const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext");
  vi.mocked(getContext, { partial: true }).mockReturnValue({
    drawImage() {},
    getImageData: () => ({
      data: pixels,
      width: 1,
      height: 1,
      colorSpace: "srgb",
    }),
  });
  const progress = vi.fn();
  const result = loadGuideArtwork(...pieces, undefined, progress);
  expect(fetchImage.mock.calls.length).toBeGreaterThanOrEqual(4);
  expect(fetchImage.mock.calls.length).toBeLessThanOrEqual(8);
  await decoding.promise;
  gate.resolve();
  const textures = await result;
  expect(peak).toBeGreaterThanOrEqual(4);
  expect(peak).toBeLessThanOrEqual(8);
  expect(progress.mock.calls).toEqual(
    Array.from({ length: 13 }, (_, n) => [n, 12]),
  );
  expect(fetchImage).toHaveBeenCalledTimes(12);
  expect(close).toHaveBeenCalledTimes(12);
  for (const url of urls) expect(textures.get(url)?.data).toEqual(pixels);
  expect(textures.get("./print-0.png")).toBe(textures.get("/print-0.png"));
});

it("reports missing artwork metadata before requesting any other print", async () => {
  const fetchImage = vi.fn();
  vi.stubGlobal("fetch", fetchImage);
  await expect(
    loadGuideArtwork(...printedPieces(["/valid", null])),
  ).rejects.toThrow("Missing printed artwork for print-1");
  expect(fetchImage).not.toHaveBeenCalled();
});

it.each(["cancel", "missing image"])(
  "stops active requests and discards queued artwork on %s",
  async (condition) => {
    const controller = new AbortController();
    const pending: AbortSignal[] = [];
    let requested = 0;
    const fail = Promise.withResolvers<Response>();
    vi.stubGlobal("fetch", (url: string, { signal }: RequestInit) => {
      requested++;
      if (condition === "missing image" && url.endsWith("/0"))
        return fail.promise;
      pending.push(signal!);
      return new Promise<Response>((_, reject) =>
        signal!.addEventListener("abort", () => reject(signal!.reason), {
          once: true,
        }),
      );
    });
    const urls = Array.from({ length: 12 }, (_, i) => `/${i}`);
    const result = loadGuideArtwork(...printedPieces(urls), controller.signal);
    const started = requested;
    expect(started).toBeGreaterThanOrEqual(4);
    expect(started).toBeLessThanOrEqual(8);
    if (condition === "cancel") {
      controller.abort();
      await expect(result).rejects.toBe(controller.signal.reason);
    } else {
      fail.resolve(new Response(null, { status: 404 }));
      await expect(result).rejects.toThrow(
        "Could not load printed artwork for print-0",
      );
    }
    expect(requested).toBe(started);
    expect(pending.every((signal) => signal.aborted)).toBe(true);
  },
);

it("drains a cancelled bitmap decode and closes its result without reporting it as loaded", async () => {
  vi.stubGlobal("fetch", async () => new Response(new Uint8Array([1])));
  const decoding = Promise.withResolvers<void>();
  const bitmap = Promise.withResolvers<{
    width: number;
    height: number;
    close: () => void;
  }>();
  vi.stubGlobal("createImageBitmap", () => {
    decoding.resolve();
    return bitmap.promise;
  });
  const controller = new AbortController();
  const progress = vi.fn();
  const result = loadGuideArtwork(
    ...printedPieces(["/slow"]),
    controller.signal,
    progress,
  );
  await decoding.promise;
  vi.useFakeTimers();
  const settled = vi.fn();
  void result.then(settled, settled);
  controller.abort();
  await vi.advanceTimersByTimeAsync(0);
  expect(settled).not.toHaveBeenCalled();
  const close = vi.fn();
  bitmap.resolve({ width: 1, height: 1, close });
  await expect(result).rejects.toBe(controller.signal.reason);
  expect(close).toHaveBeenCalledOnce();
  expect(progress.mock.calls).toEqual([[0, 1]]);
});
