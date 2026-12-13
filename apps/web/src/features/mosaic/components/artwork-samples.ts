import type { TileArtwork } from "../lib/mosaic-types";

// A sample is one pixel in the unrotated print. Both previews apply the
// placement transform when drawing the finished image.
export function paintArtworkSamples(
  canvas: HTMLCanvasElement,
  artwork: TileArtwork,
) {
  canvas.width = artwork.sample_width;
  canvas.height = artwork.sample_height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  artwork.samples.forEach((rgb, index) => {
    ctx.fillStyle = `#${rgb}`;
    ctx.fillRect(index % canvas.width, Math.floor(index / canvas.width), 1, 1);
  });
}
