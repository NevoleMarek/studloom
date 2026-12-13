import { buildBrickLinkExport, omissionsCsv, wantedListXml } from "@api/domains/bricklink/service";
import {
  getCatalogEntries,
  getCatalogRevision,
  getSupportedCatalogEntries,
} from "@api/domains/catalog/repository";
import { generateMosaicInWorker } from "@api/domains/generation/worker-pool";
import { buildMosaicResponse, validatePalette } from "@api/domains/generation";
import { baseplateColor } from "@api/domains/generation/palette";
import { catalogSwatches } from "@api/domains/catalog/swatches";
import { type CatalogPath, withCatalog } from "@api/domains/catalog/database";

import type { TileCatalogEntry } from "@lego-art/shared";

const validateEntries: (entries: TileCatalogEntry[]) => void = validatePalette;

export function createMosaicServices(catalogPath: CatalogPath) {
  return {
    getCatalogEntries: (keys: ReadonlySet<string>) => getCatalogEntries(keys, catalogPath),
    getPalette: (id: number | null) => {
      const color_swatches = withCatalog(catalogPath, catalogSwatches);
      return { color_swatches, baseplate_rgb: baseplateColor(id, color_swatches) };
    },
    getCatalogRevision: () => getCatalogRevision(catalogPath),
    getSupportedCatalogEntries: (
      excluded: ReadonlySet<string>,
      collections?: readonly string[] | null,
    ) => getSupportedCatalogEntries(excluded, collections, catalogPath),
    buildBrickLinkExport,
    omissionsCsv,
    wantedListXml,
    buildMosaicResponse,
    generateMosaic: generateMosaicInWorker,
    validatePalette: validateEntries,
  };
}
export type MosaicServices = ReturnType<typeof createMosaicServices>;
