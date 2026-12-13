import { AppError } from "@api/app/errors";
import type { MosaicRestoreRequest, TileCatalogEntry } from "@lego-art/shared";
import { MosaicRequestError } from "./errors";
import { verifyCatalogRevision } from "./selection";
import { boardSize } from "./query";
import type { MosaicServices } from "@api/mosaic-services";

export function restoreMosaic(
  services: MosaicServices,
  saved: MosaicRestoreRequest,
  assetBaseUrl: string,
) {
  const { width, height, baseplate_size, baseplate_color_id } = saved;
  boardSize([width, height], baseplate_size, baseplate_color_id);
  const { entries, palette } = restoreCatalog(services, saved);
  try {
    const mosaic = services.buildMosaicResponse(
      {
        ...saved,
        baseplate_rgb: palette.baseplate_rgb,
      },
      entries,
      assetBaseUrl,
    );
    return { ...mosaic, color_swatches: palette.color_swatches };
  } catch (error) {
    if (!(error instanceof AppError) || error.status !== 422) {
      throw error;
    }
    throw new MosaicRequestError(
      "Saved placements must cover the board exactly once with unique IDs.",
    );
  }
}

function restoreCatalog(services: MosaicServices, saved: MosaicRestoreRequest) {
  const revision = services.getCatalogRevision();
  const entries = restoredEntries(services, saved.placements);
  const palette = services.getPalette(saved.baseplate_color_id);
  verifyCatalogRevision(
    revision,
    services.getCatalogRevision(),
    "Catalog changed. Reopen the saved build to retry.",
  );
  return { entries, palette };
}

function restoredEntries(services: MosaicServices, placements: MosaicRestoreRequest["placements"]) {
  const keys = new Set(placements.map((placement) => `${placement.p}:${placement.c}`));
  const entries = services.getCatalogEntries(keys);
  if (entries.length !== keys.size) {
    throw new MosaicRequestError("The current catalog is missing a part/color in this build.");
  }
  services.validatePalette(entries);
  verifyGeometry(placements, entries);
  return entries;
}

function verifyGeometry(
  placements: MosaicRestoreRequest["placements"],
  entries: TileCatalogEntry[],
) {
  const lookup = new Map(entries.map((entry) => [`${entry.part_id}:${entry.color_id}`, entry]));
  for (const placement of placements) {
    const entry = lookup.get(`${placement.p}:${placement.c}`);
    const turned = placement.rotation % 180 !== 0;
    if (
      entry?.dimensions_studs?.[0] !== (turned ? placement.height : placement.width) ||
      entry.dimensions_studs[1] !== (turned ? placement.width : placement.height) ||
      entry.height_ldu !== placement.height_ldu ||
      entry.top_connection !== placement.top_connection
    ) {
      throw new MosaicRequestError("A saved placement does not match its catalog geometry.");
    }
  }
}
