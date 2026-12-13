import { getPublicApiUrl } from "./env";
import type { TileCatalogEntry } from "./mosaic-types";
import { parseState, type MosaicProject } from "./project-state";
import {
  check,
  record,
  string,
  int,
  choice,
  list,
  nullable,
  MAX_SELECTION,
} from "./project-values";
import { partId } from "./project-catalog";
export { MAX_GUIDE_TITLE_LENGTH, type MosaicProject } from "./project-state";

const MIB = 1024 * 1024;
const MAX_PROJECT_BYTES = 96 * MIB;
const MAX_PHOTO_BYTES = 25 * MIB;
const MAX_ART_BYTES = 1_500_000;
const artPrefix = "data:image/png;base64,";

function catalogArtworkPath(source: string, part: unknown, color: unknown) {
  const prefix = "/v1/catalog/artwork/";
  const parts = source.slice(prefix.length).split("/");
  check(
    source.startsWith(prefix) &&
      parts.length === 3 &&
      /^[a-f0-9]{64}$/.test(parts[0]) &&
      parts[1] === encodeURIComponent(partId(part)) &&
      parts[1] !== "." &&
      parts[1] !== ".." &&
      parts[2] === String(int(color)) + ".png",
    "Invalid catalog artwork path.",
  );
  return source;
}
function read(blob: Blob, format: "text" | "base64"): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () =>
      reject(new Error("Could not read the project data."));
    reader.onload = () => {
      const result = String(reader.result);
      resolve(
        format === "base64" ? result.slice(result.indexOf(",") + 1) : result,
      );
    };
    if (format === "base64") reader.readAsDataURL(blob);
    else reader.readAsText(blob);
  });
}
function binary(value: unknown, limit: number) {
  const encoded = string(
    value,
    4 * Math.ceil(limit / 3),
    /^[A-Za-z0-9+/]*={0,2}$/,
  );
  check(encoded.length > 0 && encoded.length % 4 === 0);
  const decoded = atob(encoded);
  check(decoded.length <= limit);
  const bytes = new Uint8Array(decoded.length);
  for (let i = 0; i < decoded.length; i++) bytes[i] = decoded.charCodeAt(i);
  return bytes;
}
function png(bytes: Uint8Array) {
  return (
    bytes.length >= 24 &&
    [137, 80, 78, 71, 13, 10, 26, 10].every((b, i) => bytes[i] === b) &&
    String.fromCharCode(...bytes.subarray(12, 16)) === "IHDR"
  );
}
function imageData(value: unknown) {
  const bytes = binary(value, MAX_ART_BYTES);
  check(png(bytes), "Invalid printed artwork in project.");
  const view = new DataView(bytes.buffer);
  const w = view.getUint32(16),
    h = view.getUint32(20);
  check(
    w > 0 && w <= 512 && h > 0 && h <= 512,
    "Invalid printed artwork dimensions.",
  );
  return artPrefix + value;
}
function photo(value: unknown) {
  const p = record(value);
  const type = choice(p.type, [
    "image/jpeg",
    "image/png",
    "image/webp",
  ] as const);
  const bytes = binary(p.bytes, MAX_PHOTO_BYTES);
  const matches =
    type === "image/png"
      ? png(bytes)
      : type === "image/jpeg"
        ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
        : String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF" &&
          String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP";
  check(matches, "Invalid source photo in project.");
  return new File([bytes], string(p.name, 2048), {
    type,
    lastModified: int(p.lastModified),
  });
}

// Browser recovery can retain the original File and immutable catalog URLs.
// The downloadable format separately embeds artwork for portability.
export type RecoveryCopy = { settings: Blob; photo: File | null };

export function createRecoveryCopy(project: MosaicProject): RecoveryCopy {
  const { file, ...state } = project;
  const settings = new Blob([JSON.stringify(state)], {
    type: "application/json",
  });
  check(
    settings.size + (file?.size ?? 0) <= MAX_PROJECT_BYTES,
    "The project exceeds the recovery size limit.",
  );
  return { settings, photo: file };
}

export async function decodeRecoveryCopy(
  copy: RecoveryCopy,
): Promise<MosaicProject> {
  const { settings, photo } = copy;
  check(
    settings instanceof Blob && settings.size <= MAX_PROJECT_BYTES,
    "Invalid local recovery copy.",
  );
  check(
    photo === null ||
      (photo instanceof File &&
        photo.size <= MAX_PHOTO_BYTES &&
        ["image/jpeg", "image/png", "image/webp"].includes(photo.type)),
    "Invalid recovery photo.",
  );
  return parseState(
    JSON.parse(await read(settings, "text")),
    photo,
    (value, part, color) => {
      const source = string(value, MAX_ART_BYTES * 2);
      return source.startsWith(artPrefix)
        ? imageData(source.slice(artPrefix.length))
        : catalogArtworkPath(source, part, color);
    },
  );
}

export async function decodeMosaicProject(file: File): Promise<MosaicProject> {
  check(
    file.size <= MAX_PROJECT_BYTES,
    "Project files must be 96 MiB or smaller.",
  );
  let raw: unknown;
  try {
    raw = JSON.parse(await read(file, "text"));
  } catch {
    throw new Error("This file is not a valid mosaic project.");
  }
  const data = record(raw);
  check(data.format === "lego-art", "Choose a Studloom .legoart project file.");
  check(data.version === 1, "This project version is not supported.");
  const images = list(data.artwork, MAX_SELECTION, imageData);
  const state = parseState(data.settings, nullable(data.photo, photo), images);
  // Release each bounded raster before decoding the next print.
  for (const source of images) {
    const image = new Image();
    try {
      image.src = source;
      await image.decode();
    } catch {
      throw new Error("Invalid printed artwork in project.");
    } finally {
      image.removeAttribute("src");
    }
  }
  return state;
}

export async function encodeMosaicProject(
  project: MosaicProject,
): Promise<Blob> {
  const { file, ...settings } = project;
  check(
    !file || file.size <= MAX_PHOTO_BYTES,
    "The source photo must be 25 MiB or smaller.",
  );
  const artwork: string[] = [];
  const references = new Map<string, string>();
  let bytes = file ? 4 * Math.ceil(file.size / 3) : 0;
  async function portableEntry<T extends TileCatalogEntry>(e: T) {
    if (!e.artwork) return e;
    const source = e.artwork.image_url;
    let ref = references.get(source);
    if (!ref) {
      let encoded: string;
      if (source.startsWith(artPrefix))
        encoded = source.slice(artPrefix.length);
      else {
        catalogArtworkPath(source, e.part_id, e.color_id);
        const response = await fetch(getPublicApiUrl() + source, {
          // An <img> request can cache a response without the CORS headers needed here.
          cache: "reload",
          redirect: "error",
        });
        check(response.ok, "Could not save printed artwork. Try saving again.");
        const blob = await response.blob();
        check(blob.size <= MAX_ART_BYTES, "Printed artwork is too large.");
        encoded = await read(blob, "base64");
      }
      imageData(encoded);
      bytes += encoded.length;
      check(
        bytes <= MAX_PROJECT_BYTES,
        "The project exceeds the 96 MiB file limit.",
      );
      ref = "artwork:" + artwork.length;
      references.set(source, ref);
      artwork.push(encoded);
    }
    return { ...e, artwork: { ...e.artwork, image_url: ref } };
  }
  const selection = [];
  for (const item of settings.selection)
    selection.push(await portableEntry(item));
  const extras = [];
  for (const { entry, quantity } of settings.extras ?? [])
    extras.push({ entry: await portableEntry(entry), quantity });
  const catalog_entries = [];
  for (const item of settings.mosaic?.catalog_entries ?? [])
    catalog_entries.push(await portableEntry(item));
  const portable = {
    ...settings,
    selection,
    extras,
    mosaic: settings.mosaic
      ? { ...settings.mosaic, catalog_entries, asset_base_url: "" }
      : null,
  };
  const source = file
    ? {
        name: file.name,
        type: file.type,
        lastModified: file.lastModified,
        bytes: await read(file, "base64"),
      }
    : null;
  // Validate the same wire contract on both routes. This also removes backend-only
  // catalog fields and HTTP asset locations from the portable document.
  const { file: original, ...validated } = parseState(
    portable,
    file,
    artwork.map((_, i) => "artwork:" + i),
  );
  if (original && source) photo(source);
  const output = new Blob(
    [
      JSON.stringify({
        format: "lego-art",
        version: 1,
        photo: source,
        artwork,
        settings: validated,
      }),
    ],
    { type: "application/json" },
  );
  check(
    output.size <= MAX_PROJECT_BYTES,
    "The project exceeds the 96 MiB file limit.",
  );
  return output;
}
