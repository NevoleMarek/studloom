import path from "node:path";
import type { ArtworkSource, TileArtwork } from "@lego-art/shared";
import { GeometryError } from "./errors";
import { type Bounds, type Face, LDrawGeometry } from "./ldraw";
import { linesOf, sha256 } from "./ldraw-source";
import { rasterize } from "./raster";

async function readColors(root: string) {
  const raw = await Bun.file(path.join(root, "LDConfig.ldr")).bytes();
  const codes = new Map<string, string>();
  for (const line of linesOf(new TextDecoder().decode(raw))) {
    const match = /!COLOUR .* CODE\s+(?<code>\d+)\s+VALUE\s+#(?<rgb>[A-Fa-f0-9]{6})/u.exec(
      line,
    )?.groups;
    const alpha = /\bALPHA (?<alpha>\d+)/u.exec(line)?.groups?.alpha;
    if (
      match?.code !== undefined &&
      match.rgb !== undefined &&
      (alpha === undefined || alpha === "255") &&
      !line.includes(" MATERIAL ")
    ) {
      codes.set(match.code, match.rgb);
    }
  }
  const source: ArtworkSource = {
    path: "LDConfig.ldr",
    sha256: sha256(raw),
    author: "LDraw.org",
    license: "No license header; RGB colour definitions",
  };
  return { codes, source };
}
function isTopFace({ color, points }: Face, [lower, upper]: Bounds, codes: Map<string, string>) {
  if (!points.every((point) => Math.abs(point[1] - lower[1]) < 0.001)) {
    if (color !== "16") {
      throw new GeometryError("Decoration includes non-top surfaces");
    }
    return false;
  }
  if (
    points.some(
      (point) =>
        point[0] < lower[0] - 0.01 ||
        point[0] > upper[0] + 0.01 ||
        point[2] < lower[2] - 0.01 ||
        point[2] > upper[2] + 0.01,
    )
  ) {
    throw new GeometryError("Artwork exceeds reviewed tile footprint");
  }
  if (color !== "16" && !codes.has(color) && !/^0x2[0-9a-fA-F]{6}$/u.test(color)) {
    throw new GeometryError(`Unsupported or translucent artwork color: ${color}`);
  }
  return true;
}

export class LDrawArtwork extends LDrawGeometry {
  private config: Awaited<ReturnType<typeof readColors>> | null = null;
  private loaded: { bounds: Bounds; faces: Face[] } | null = null;

  public async load(model: string, bounds: Bounds) {
    this.config ??= await readColors(this.library);
    this.sources = {};
    this.loaded = null;
    const faces: Face[] = [];
    for await (const face of this.polygons(model, true)) {
      if (isTopFace(face, bounds, this.config.codes)) {
        faces.push(face);
      }
    }
    if (!faces.some((face) => face.color !== "16")) {
      throw new GeometryError("No colored top-face decoration");
    }
    this.loaded = { bounds, faces };
  }
  private provenance(config: ArtworkSource): ArtworkSource[] {
    const sources: ArtworkSource[] = [];
    for (const name of Object.keys(this.sources).toSorted()) {
      const source = this.sources[name];
      if (source !== undefined) {
        sources.push({ path: name, ...source });
      }
    }
    return [...sources, config];
  }
  public async render(baseRgb: string): Promise<TileArtwork & { image_sha256: string }> {
    if (this.loaded === null || this.config === null) {
      throw new GeometryError("No artwork model loaded");
    }
    if (!/^[a-fA-F0-9]{6}$/u.test(baseRgb)) {
      throw new GeometryError("Invalid base color");
    }
    const sources = this.provenance(this.config.source);
    const { width, height, samples, png } = await rasterize(this.loaded.bounds, this.loaded.faces, {
      base: baseRgb,
      codes: this.config.codes,
    });
    return {
      image_sha256: sha256(png),
      image_url: `data:image/png;base64,${png.toString("base64")}`,
      width,
      height,
      sample_width: width * 4,
      sample_height: height * 4,
      samples,
      orientation: "ldraw-x-right-z-up",
      license: "CC BY 4.0",
      sources,
    };
  }
}
