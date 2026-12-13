import { Hono } from "hono";
import { mosaicRestoreRequestSchema, mosaicSelectionRequestSchema } from "@lego-art/shared";
import { demoMosaic } from "./demo";
import { createExportRoutes } from "./exports";
import type { MosaicRepository } from "./memory-repository";
import { uploadQuery } from "./query";
import type { MosaicServices } from "@api/mosaic-services";
import { restoreMosaic } from "./restore";
import { resolveEntries, uploadSelection, verifyCatalogRevision } from "./selection";
import { MIB, boundedBody, parseBody, readUpload } from "./upload";

export function createMosaicRoutes(
  services: MosaicServices,
  repository: MosaicRepository,
  assetBaseUrl: string,
) {
  const retrieve = (id: string) =>
    id === "demo" ? demoMosaic(assetBaseUrl) : repository.getMosaic(id);
  return new Hono<{ Bindings: Pick<Bun.Server<undefined>, "timeout"> }>()
    .post("/selections", async (c) => {
      const body = await boundedBody(c.req.raw, MIB, "Selection must be 1 MiB or smaller.");
      const selection = parseBody(
        body,
        mosaicSelectionRequestSchema,
        "Supply allowed keys or all_supported=true and optional excluded keys, with optional basic, printed or theme:<id> collections.",
      );
      const entries = resolveEntries(services, selection);
      const id = repository.saveSelection(selection, services.getCatalogRevision());
      return c.json({ id, entry_count: entries.length }, 201);
    })
    .post("/", async (c) => {
      const mosaic = await generate(c.req.raw, { services, repository, assetBaseUrl }, c.env);
      return c.json(repository.saveMosaic(mosaic), 201);
    })
    .post("/restore", async (c) => {
      const body = await boundedBody(c.req.raw, 8 * MIB, "Saved build must be 8 MiB or smaller.");
      const saved = parseBody(
        body,
        mosaicRestoreRequestSchema,
        "Invalid saved board settings or placement data.",
      );
      return c.json(repository.saveMosaic(restoreMosaic(services, saved, assetBaseUrl)), 201);
    })
    .get("/:id", (c) => c.json(retrieve(c.req.param("id"))))
    .route("/", createExportRoutes(services, retrieve));
}

async function generate(
  request: Request,
  {
    services,
    repository,
    assetBaseUrl,
  }: { services: MosaicServices; repository: MosaicRepository; assetBaseUrl: string },
  server?: Pick<Bun.Server<undefined>, "timeout">,
) {
  const query = uploadQuery(new URL(request.url).searchParams);
  const revision = services.getCatalogRevision();
  const entries = resolveEntries(services, uploadSelection(query, revision, repository));
  const palette = services.getPalette(query.color);
  verifyCatalogRevision(revision, services.getCatalogRevision());
  const { bytes, mask } = await readUpload(request, query.width, query.height);
  // The client has finished uploading. Queued and running jobs can exceed Bun's idle timeout.
  server?.timeout?.(request, 0);
  const mosaic = await services.generateMosaic(
    bytes,
    {
      signal: request.signal,
      width: query.width,
      height: query.height,
      max_copies_per_part: query.cap,
      crop: query.crop,
      baseplate_size: query.size,
      baseplate_color_id: query.color,
      baseplate_rgb: palette.baseplate_rgb,
      fill_strategy: query.strategy,
      piece_type_mask: mask,
      asset_base_url: assetBaseUrl,
    },
    entries,
  );
  return { ...mosaic, color_swatches: palette.color_swatches };
}
