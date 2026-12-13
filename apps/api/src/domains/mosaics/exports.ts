import { Hono } from "hono";
import { type MosaicResponse, brickLinkExportRequestSchema } from "@lego-art/shared";
import { AppError, queryError } from "@api/app/errors";
import { MosaicRequestError } from "./errors";
import type { MosaicServices } from "@api/mosaic-services";
import { MIB, boundedBody, parseBody } from "./upload";

function partialConsent(value: string | undefined) {
  if (value === undefined) {
    return false;
  }
  if (["1", "on", "t", "true", "y", "yes"].includes(value.toLowerCase())) {
    return true;
  }
  if (["0", "off", "f", "false", "n", "no"].includes(value.toLowerCase())) {
    return false;
  }
  throw queryError("allow_partial", value, {
    type: "bool_parsing",
    msg: "Input should be a valid boolean, unable to interpret input",
  });
}

export function createExportRoutes(
  services: MosaicServices,
  retrieve: (id: string) => MosaicResponse,
) {
  async function report(id: string, request: Request) {
    const mosaic = retrieve(id);
    if (request.method === "GET") {
      return services.buildBrickLinkExport(mosaic);
    }
    const body = await boundedBody(request, 8 * MIB, "Extra pieces must fit in 8 MiB.");
    const { extras } = parseBody(
      body,
      brickLinkExportRequestSchema,
      "Supply extra part numbers, color IDs and positive quantities up to 99999.",
    );
    return services.buildBrickLinkExport(mosaic, extras);
  }
  return new Hono()
    .on(["GET", "POST"], "/:id/bricklink", async (c) =>
      c.json(await report(c.req.param("id"), c.req.raw)),
    )
    .on(["GET", "POST"], "/:id/bricklink.xml", async (c) => {
      const result = await report(c.req.param("id"), c.req.raw);
      const partial = partialConsent(c.req.query("allow_partial"));
      if (result.items.length === 0) {
        throw new MosaicRequestError("No mapped physical pieces are available to export.");
      }
      if (result.omissions.length > 0 && !partial) {
        throw new AppError(
          409,
          "Some parts or colors have missing or ambiguous BrickLink mappings. Review the omissions and explicitly allow a partial export.",
        );
      }
      const filename =
        result.omissions.length > 0 ? "mosaic-bricklink-partial.xml" : "mosaic-bricklink.xml";
      return c.body(services.wantedListXml(result), 200, {
        "Content-Type": "application/xml",
        "Content-Disposition": `attachment; filename="${filename}"`,
      });
    })
    .on(["GET", "POST"], "/:id/bricklink-omissions.csv", async (c) => {
      const result = await report(c.req.param("id"), c.req.raw);
      return c.body(services.omissionsCsv(result), 200, {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="mosaic-bricklink-omissions.csv"',
      });
    });
}
