import { z } from "zod";
import { cachedEnv } from "@api/app/config";

import { installedCatalogPath } from "@api/local-catalog";

export const getCatalogConfig = cachedEnv(
  z.object({
    LEGO_ART_CATALOG_DB: z
      .string()
      .trim()
      .optional()
      .transform((explicit) => explicit ?? installedCatalogPath()),
  }),
);
