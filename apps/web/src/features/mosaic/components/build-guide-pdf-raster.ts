import { type PDFDocument } from "pdf-lib";
import {
  rasterizeIsometric,
  type Texture,
  type Bounds,
  type IsometricScene,
} from "./isometric-geometry";

export const intersects =
  (view: Bounds) =>
  ({ mesh, x, y }: IsometricScene["instances"][number]) =>
    mesh.bounds.maxX + x >= view.minX &&
    mesh.bounds.minX + x <= view.maxX &&
    mesh.bounds.maxY + y >= view.minY &&
    mesh.bounds.minY + y <= view.maxY;
export function createGuideRaster(
  pdf: PDFDocument,
  textures: Map<string, Texture>,
  check: () => void,
  yieldIfNeeded: () => Promise<void>,
) {
  const canvas = document.createElement("canvas"),
    overlay = document.createElement("canvas");
  let buffer = {
    pixels: new Uint8ClampedArray(0),
    owners: new Uint32Array(0),
    depths: new Float32Array(0),
  };
  const raster = async (
    scene: IsometricScene,
    width: number,
    height: number,
    preserve = false,
  ) => {
    check();
    if (buffer.pixels.length !== width * height * 4)
      buffer = {
        pixels: new Uint8ClampedArray(width * height * 4),
        owners: new Uint32Array(width * height),
        depths: new Float32Array(width * height),
      };
    if (!scene.instances.length) {
      if (!preserve) {
        buffer.pixels.fill(0);
        buffer.owners.fill(0);
        buffer.depths.fill(-Infinity);
      }
      return { ...buffer, width, height };
    }
    for (let offset = 0; offset < scene.instances.length; offset += 64) {
      check();
      rasterizeIsometric(
        { ...scene, instances: scene.instances.slice(offset, offset + 64) },
        width,
        height,
        textures,
        buffer,
        { preserveBuffers: preserve || offset > 0 },
      );
      await yieldIfNeeded();
    }
    check();
    return { ...buffer, width, height };
  };
  const put = (
    target: HTMLCanvasElement,
    pixels: Uint8ClampedArray,
    width: number,
    height: number,
  ) => {
    target.width = width;
    target.height = height;
    const context = target.getContext("2d");
    if (!context)
      throw new Error("PDF rendering needs browser canvas support.");
    context.putImageData(
      new ImageData(
        new Uint8ClampedArray(pixels.buffer as ArrayBuffer),
        width,
        height,
      ),
      0,
      0,
    );
    return context;
  };
  const encode = async (
    target: HTMLCanvasElement,
    transparent: boolean,
    quality = 0.91,
  ) => {
    check();
    const blob = await new Promise<Blob>((resolve, reject) =>
      target.toBlob(
        (value) =>
          value
            ? resolve(value)
            : reject(new Error("Could not encode the PDF illustration.")),
        transparent ? "image/png" : "image/jpeg",
        quality,
      ),
    );
    check();
    const bytes = await blob.arrayBuffer();
    const image = transparent
      ? await pdf.embedPng(bytes)
      : await pdf.embedJpg(bytes);
    await image.embed();
    return image;
  };

  return { canvas, overlay, raster, put, encode, check, yieldIfNeeded };
}

export type GuideRaster = ReturnType<typeof createGuideRaster>;
