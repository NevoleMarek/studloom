import { physicalBaseplateSize } from "./baseplate-size";
import { getPublicApiUrl } from "./env";
import type { PieceTypeMask } from "./piece-type-mask";
import type { ImageCropRect } from "./image-crop";
import type {
  BrickFamily,
  ExtraPiece,
  FillStrategy,
  MosaicResponse,
  PartCatalogResponse,
  CollectionKey,
  ThemeCatalogResponse,
} from "./mosaic-types";

type Service = "Mosaic generation" | "The parts catalog" | "BrickLink export";

async function request(service: Service, path: string, init?: RequestInit) {
  let response: Response;
  try {
    response = await fetch(getPublicApiUrl() + path, init);
  } catch (cause) {
    init?.signal?.throwIfAborted();
    if (cause instanceof DOMException && cause.name === "AbortError")
      throw cause;
    throw new Error(
      `${service} could not be reached. Check your connection and try again.`,
      { cause },
    );
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(
      typeof body?.detail === "string" && body.detail.trim()
        ? body.detail
        : `${service} is unavailable (HTTP ${response.status}). Try again in a moment.`,
    );
  }
  return response;
}

async function requestJson<T>(...args: Parameters<typeof request>): Promise<T> {
  const response = await request(...args);
  return response.json() as Promise<T>;
}

export async function generateMosaic(
  file: File,
  width: number,
  height: number,
  selection: { collections?: CollectionKey[] } & (
    | { allowed: string[] }
    | { all_supported: true; excluded: string[] }
  ),
  maxCopiesPerPart: number | null = null,
  signal?: AbortSignal,
  isCurrent: () => boolean = () => true,
  crop?: ImageCropRect,
  baseplateSize: number = 32,
  baseplateColorId?: number,
  pieceTypeMask?: PieceTypeMask,
  fillStrategy: FillStrategy = "balanced",
): Promise<MosaicResponse> {
  const token = await requestJson<{ id: string }>(
    "Mosaic generation",
    "/v1/mosaics/selections",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(selection),
      signal,
    },
  );
  signal?.throwIfAborted();
  if (!isCurrent()) throw new DOMException("Selection changed", "AbortError");
  const params = new URLSearchParams({
    width: String(width),
    height: String(height),
    baseplate_size: String(baseplateSize),
    selection_id: token.id,
    fill_strategy: fillStrategy,
  });
  if (baseplateColorId !== undefined)
    params.set("baseplate_color_id", String(baseplateColorId));
  if (maxCopiesPerPart !== null)
    params.set("max_copies_per_part", String(maxCopiesPerPart));
  if (crop) {
    for (const [key, value] of Object.entries(crop))
      params.set(`crop_${key}`, String(value));
  }
  const form =
    pieceTypeMask && /[123]/.test(pieceTypeMask.cells) ? new FormData() : null;
  if (form && pieceTypeMask) {
    form.append("image", file);
    form.append("piece_type_mask", JSON.stringify(pieceTypeMask));
  }
  return requestJson<MosaicResponse>(
    "Mosaic generation",
    `/v1/mosaics?${params}`,
    {
      method: "POST",
      ...(form
        ? {}
        : { headers: { "Content-Type": "application/octet-stream" } }),
      body: form ?? file,
      signal,
    },
  );
}

export async function restoreMosaic(
  mosaic: MosaicResponse,
  signal: AbortSignal,
): Promise<MosaicResponse> {
  const { width, height, baseplate_color_id, fill_strategy, placements } =
    mosaic;
  return requestJson<MosaicResponse>(
    "BrickLink export",
    `/v1/mosaics/restore`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        width,
        height,
        baseplate_size: physicalBaseplateSize(mosaic),
        baseplate_color_id,
        fill_strategy,
        placements,
      }),
      signal,
    },
  );
}

export const CATALOG_PAGE_SIZE = 200;

export async function fetchPartCatalog({
  query = "",
  compatibility = "supported",
  offset = 0,
  decorated = false,
  brickFamily,
  footprintSize,
  collections = ["basic"],
}: {
  query?: string;
  compatibility?: string;
  offset?: number;
  decorated?: boolean;
  brickFamily?: BrickFamily;
  footprintSize?: string;
  collections?: CollectionKey[];
} = {}): Promise<PartCatalogResponse> {
  if (collections.length === 0)
    return {
      revision: "",
      entries: [],
      total: 0,
      offset,
      limit: CATALOG_PAGE_SIZE,
    };
  const params = new URLSearchParams({
    q: query,
    offset: String(offset),
    limit: String(CATALOG_PAGE_SIZE),
    include_facets: "false",
  });
  for (const collection of collections)
    params.append("collections", collection);
  if (compatibility) params.set("compatibility", compatibility);
  if (decorated) params.set("decorated", "true");
  if (brickFamily) params.set("brick_family", brickFamily);
  if (footprintSize) params.set("footprint_size", footprintSize);
  return requestJson<PartCatalogResponse>(
    "The parts catalog",
    `/v1/catalog/parts?${params}`,
    {
      cache: "no-store",
    },
  );
}

/** Read a single snapshot in catalog order, with at most four requests in flight. */
export async function fetchAllCatalogParts(
  filters: Parameters<typeof fetchPartCatalog>[0],
) {
  const first = await fetchPartCatalog(filters);
  const { limit, revision, total } = first;
  if (limit <= 0 || first.entries.length !== Math.min(limit, total))
    throw new Error("Incomplete catalog response");
  const entries = [...first.entries];
  for (let start = limit; start < total; start += 4 * limit) {
    const batch = [];
    for (
      let offset = start;
      offset < Math.min(start + 4 * limit, total);
      offset += limit
    ) {
      batch.push(fetchPartCatalog({ ...filters, offset }));
    }
    for (const page of await Promise.all(batch)) {
      if (page.revision !== revision || page.total !== total)
        throw new Error("Catalog changed while loading pieces");
      if (
        page.offset !== entries.length ||
        page.entries.length !== Math.min(limit, total - page.offset)
      )
        throw new Error("Incomplete catalog response");
      entries.push(...page.entries);
    }
  }
  return entries;
}

export async function fetchThemeCatalog(): Promise<ThemeCatalogResponse> {
  return requestJson<ThemeCatalogResponse>(
    "The parts catalog",
    `/v1/catalog/themes`,
    {
      cache: "no-store",
    },
  );
}

function brickLinkRequest(extras?: ExtraPiece[]): RequestInit {
  if (!extras?.length) return { cache: "no-store" };
  return {
    cache: "no-store",
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      extras: extras.map(({ entry, quantity }) => ({
        part_id: entry.part_id,
        color_id: entry.color_id,
        quantity,
      })),
    }),
  };
}

export async function fetchBrickLinkExport(
  mosaicId: string,
  extras?: ExtraPiece[],
): Promise<import("./mosaic-types").BrickLinkExport> {
  return requestJson(
    "BrickLink export",
    `/v1/mosaics/${encodeURIComponent(mosaicId)}/bricklink`,
    brickLinkRequest(extras),
  );
}

export async function fetchBrickLinkFile(
  mosaicId: string,
  format: "xml" | "omissions",
  allowPartial = false,
  extras?: ExtraPiece[],
): Promise<Blob> {
  const suffix =
    format === "omissions"
      ? "bricklink-omissions.csv"
      : `bricklink.xml?allow_partial=${allowPartial}`;
  const response = await request(
    "BrickLink export",
    `/v1/mosaics/${encodeURIComponent(mosaicId)}/${suffix}`,
    brickLinkRequest(extras),
  );
  return response.blob();
}
