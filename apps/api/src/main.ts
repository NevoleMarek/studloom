import { type BuildOptions, buildApp } from "@api/app/build-app";
import { type CatalogPath, configuredPath } from "@api/domains/catalog/database";
import { createMosaicServices } from "@api/mosaic-services";
import { createCatalogRoutes } from "@api/domains/catalog/routes";
import {
  type MosaicRepository,
  createMosaicRepository,
} from "@api/domains/mosaics/memory-repository";
import { createMosaicRoutes } from "@api/domains/mosaics/routes";

export function createApp({
  assetBaseUrl = "",
  catalogPath = configuredPath(),
  mosaics = createMosaicRepository(),
  ...options
}: BuildOptions & {
  assetBaseUrl?: string;
  catalogPath?: CatalogPath;
  mosaics?: MosaicRepository;
}) {
  const services = createMosaicServices(catalogPath);
  return buildApp(options)
    .route("/v1/catalog", createCatalogRoutes(catalogPath))
    .route("/v1/mosaics", createMosaicRoutes(services, mosaics, assetBaseUrl));
}

export type AppType = ReturnType<typeof createApp>;
