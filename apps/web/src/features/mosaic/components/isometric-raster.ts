import { fitIsometric, project } from "./isometric-projection";
import type { IsometricScene } from "./isometric-geometry";
import type { Vertex } from "./isometric-mesh";

export type Texture = {
  width: number;
  height: number;
  data: Uint8ClampedArray;
};
type ScreenVertex = { x: number; y: number; d: number };

/** Shade a narrow molded lip on the material side of the physical edge.
 * The directed contours wind oppositely around holes. The same inward normal
 * also works for stud caps and every quarter-turn of the piece.
 */
function shadeGuideRim(
  a: ScreenVertex,
  b: ScreenVertex,
  scale: number,
  instance: IsometricScene["instances"][number],
  pixels: Uint8ClampedArray,
  owners: Uint32Array,
  depths: Float32Array,
  width: number,
  height: number,
  outline: boolean,
) {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  if (length < 0.001) return;
  const nx = -dy / length,
    ny = dx / length;
  // A thin parting line and a wider bevel stay proportional as print size changes.
  // At 300 dpi a pair of adjacent 1.5 px outlines makes a 0.72 pt join.
  const seam = Math.max(outline ? 1.5 : 0.45, 0.012 * scale);
  const lip = Math.max(outline ? seam + 0.5 : 1.1, 0.047 * scale);
  const light = nx * 0.55 + ny * 0.84;
  const diffuse = 0.69 + 0.26 * light;
  const reflected = 9 + 59 * Math.max(0, light);
  const horizontal = Math.abs(dx) >= Math.abs(dy);
  const majorA = horizontal ? a.x : a.y,
    minorA = horizontal ? a.y : a.x;
  const majorD = horizontal ? dx : dy,
    minorD = horizontal ? dy : dx;
  const majorSize = horizontal ? width : height,
    minorSize = horizontal ? height : width;
  const pad = lip + 1;
  const first = Math.max(
    0,
    Math.floor(Math.min(majorA, majorA + majorD) - pad),
  );
  const last = Math.min(
    majorSize - 1,
    Math.ceil(Math.max(majorA, majorA + majorD) + pad),
  );
  for (let major = first; major <= last; major++) {
    const mid = minorA + ((major + 0.5 - majorA) * minorD) / majorD;
    const extent = (pad * length) / Math.abs(majorD);
    const lo = Math.max(0, Math.floor(mid - extent));
    const hi = Math.min(minorSize - 1, Math.ceil(mid + extent));
    for (let minor = lo; minor <= hi; minor++) {
      const x = horizontal ? major : minor,
        y = horizontal ? minor : major;
      const rx = x + 0.5 - a.x,
        ry = y + 0.5 - a.y;
      const inward = rx * nx + ry * ny;
      if (inward < -0.5 || inward > lip + 0.5) continue;
      const along = (rx * dx + ry * dy) / (length * length);
      if (along < 0 || along > 1) continue;
      const index = y * width + x;
      if (
        owners[index] !== instance.owner ||
        a.d + (b.d - a.d) * along < depths[index] - pad / scale
      )
        continue;
      const coverage = Math.min(1, lip + 0.5 - inward, inward + 0.5);
      const bevel = Math.max(0, Math.min(1, inward - seam + 0.5));
      const factor = 0.45 + (diffuse - 0.45) * bevel;
      const p = index * 4;
      // A pale parting line survives printing on dark plastic and dark artwork.
      const dark =
        outline &&
        0.2126 * pixels[p] + 0.7152 * pixels[p + 1] + 0.0722 * pixels[p + 2] <
          90;
      const sheen = reflected * bevel + (dark ? 106 * (1 - bevel) : 0);
      // Shade the visible face, including any decoration extending to its edge.
      pixels[p] += (pixels[p] * (factor - 1) + sheen) * coverage;
      pixels[p + 1] += (pixels[p + 1] * (factor - 1) + sheen) * coverage;
      pixels[p + 2] += (pixels[p + 2] * (factor - 1) + sheen) * coverage;
    }
  }
}

/** Software z-buffer: faces, holes, studs and prints share exactly the same visibility test. */
export function rasterizeIsometric(
  scene: IsometricScene,
  width: number,
  height: number,
  textures = new Map<string, Texture>(),
  buffers?: {
    pixels: Uint8ClampedArray;
    owners: Uint32Array;
    depths: Float32Array;
  },
  options: { preserveBuffers?: boolean } = {},
) {
  const pixels =
    buffers?.pixels.length === width * height * 4
      ? options.preserveBuffers
        ? buffers.pixels
        : buffers.pixels.fill(0)
      : new Uint8ClampedArray(width * height * 4);
  const owners =
    buffers?.owners.length === width * height
      ? options.preserveBuffers
        ? buffers.owners
        : buffers.owners.fill(0)
      : new Uint32Array(width * height);
  const depths =
    buffers?.depths.length === width * height
      ? options.preserveBuffers
        ? buffers.depths
        : buffers.depths.fill(-Infinity)
      : new Float32Array(width * height).fill(-Infinity);
  const fit = fitIsometric(scene.bounds, width, height);
  for (const instance of scene.instances) {
    const { mesh, color, owner } = instance;
    const texture = instance.artwork
      ? textures.get(instance.artwork)
      : undefined;
    const screen = (v: Vertex) => {
      const p = project(v.x, v.y, v.z, scene.projection);
      return {
        x: (p.x + instance.x) * fit.scale + fit.x,
        y: (p.y + instance.y) * fit.scale + fit.y,
        d: p.depth + instance.depth,
        u: v.u,
        v: v.v,
      };
    };
    for (const face of mesh.faces) {
      const [a, b, c] = face.vertices.map(screen);
      const area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
      if (Math.abs(area) < 1e-8) continue;
      const minX = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x))),
        maxX = Math.min(width - 1, Math.ceil(Math.max(a.x, b.x, c.x)));
      const minY = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y))),
        maxY = Math.min(height - 1, Math.ceil(Math.max(a.y, b.y, c.y)));
      for (let y = minY; y <= maxY; y++)
        for (let x = minX; x <= maxX; x++) {
          const px = x + 0.5,
            py = y + 0.5;
          const wb =
            ((px - a.x) * (c.y - a.y) - (py - a.y) * (c.x - a.x)) / area;
          const wc =
            ((b.x - a.x) * (py - a.y) - (b.y - a.y) * (px - a.x)) / area;
          const wa = 1 - wb - wc;
          if (wa < -1e-8 || wb < -1e-8 || wc < -1e-8) continue;
          const d = wa * a.d + wb * b.d + wc * c.d,
            index = y * width + x;
          if (d < depths[index] - 1e-5) continue;
          depths[index] = d;
          owners[index] = owner;
          let r = color[0],
            g = color[1],
            blue = color[2];
          if (texture && face.artwork) {
            const u = Math.max(
              0,
              Math.min(
                texture.width - 1,
                Math.floor((wa * a.u + wb * b.u + wc * c.u) * texture.width),
              ),
            );
            const v = Math.max(
              0,
              Math.min(
                texture.height - 1,
                Math.floor((wa * a.v + wb * b.v + wc * c.v) * texture.height),
              ),
            );
            const t = (v * texture.width + u) * 4,
              alpha = texture.data[t + 3] / 255;
            r += (texture.data[t] - r) * alpha;
            g += (texture.data[t + 1] - g) * alpha;
            blue += (texture.data[t + 2] - blue) * alpha;
          }
          const p = index * 4;
          pixels[p] = r * face.shade + face.reflection;
          pixels[p + 1] = g * face.shade + face.reflection;
          pixels[p + 2] = blue * face.shade + face.reflection;
          pixels[p + 3] = 255;
        }
    }
  }
  // Physical edges only: no diagonal lines from the triangulation, and no hidden edges.
  for (const instance of scene.instances)
    for (let i = 0; i < instance.mesh.edges.length; i++) {
      const edge = instance.mesh.edges[i];
      const outline =
        !!scene.outlinePieces && i < instance.mesh.boundary.length;
      const [a, b] = edge.map((v) => {
        const p = project(v.x, v.y, v.z, scene.projection);
        return {
          x: (p.x + instance.x) * fit.scale + fit.x,
          y: (p.y + instance.y) * fit.scale + fit.y,
          d: p.depth + instance.depth,
        };
      });
      if (
        (scene.shadeRims || scene.projection === "guide") &&
        instance.owner > 0 &&
        (outline || fit.scale >= 8)
      ) {
        shadeGuideRim(
          a,
          b,
          fit.scale,
          instance,
          pixels,
          owners,
          depths,
          width,
          height,
          outline,
        );
        continue;
      }
      const steps = Math.max(
        1,
        Math.ceil(Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y))),
      );
      for (let step = 0; step <= steps; step++) {
        const t = step / steps,
          x = Math.floor(a.x + (b.x - a.x) * t),
          y = Math.floor(a.y + (b.y - a.y) * t);
        if (x < 0 || x >= width || y < 0 || y >= height) continue;
        const index = y * width + x;
        // A pixel covers a finite area; permit half a pixel of depth error on an edge.
        if (
          owners[index] !== instance.owner ||
          a.d + (b.d - a.d) * t < depths[index] - 1.5 / fit.scale
        )
          continue;
        const p = index * 4;
        pixels[p] *= 0.7;
        pixels[p + 1] *= 0.7;
        pixels[p + 2] *= 0.7;
      }
    }
  return { pixels, owners, width, height };
}
