import { Hono } from "hono";
import { designsQuery, intMessage, integer, partsQuery, validateQuery } from "./query";
import { type CatalogPath, configuredPath } from "./database";
import { listCatalogDesigns } from "./designs";
import { artworkNotFound } from "./errors";
import { listCatalogParts } from "./parts";
import { getCatalogArtwork } from "./repository";
import { listCatalogThemes } from "./themes";

export function createCatalogRoutes(path: CatalogPath = configuredPath()) {
  return new Hono()
    .get("/designs", validateQuery(designsQuery), (c) =>
      c.json(listCatalogDesigns(c.req.valid("query"), path)),
    )
    .get("/tiles", (c) => {
      const { revision, entries } = listCatalogParts(
        { tiles_only: true, limit: 2_000_000, include_facets: false },
        path,
      );
      return c.json({ revision, entries });
    })
    .get("/parts", validateQuery(partsQuery), (c) =>
      c.json(listCatalogParts(c.req.valid("query"), path)),
    )
    .get("/themes", (c) => c.json(listCatalogThemes(path)))
    .get("/artwork/:digest/:part/:filename{.+[.]png}", (c) => {
      const { digest, part, filename } = c.req.param();
      const color = integer.safeParse(filename.slice(0, -4));
      if (!color.success) {
        return c.json(
          {
            detail: [
              {
                loc: ["path", "color_id"],
                msg: intMessage,
                input: filename.slice(0, -4),
                type: "int_parsing",
              },
            ],
          },
          422,
        );
      }
      const bytes = getCatalogArtwork({ digest, part, color: color.data }, path);
      if (!bytes) {
        throw artworkNotFound();
      }
      return c.body(bytes, 200, {
        "Content-Type": "image/png",
        "Cache-Control": "public, max-age=31536000, immutable",
      });
    });
}
