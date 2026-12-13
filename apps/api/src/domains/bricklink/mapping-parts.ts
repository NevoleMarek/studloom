import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import type { z } from "zod";
import { geometrySchema, type identitySchema, type solidSchema } from "./mapping-inputs";

export interface CatalogPart {
  part_id: string;
  geometry: string;
}
interface Reviews {
  solids: Record<string, z.infer<typeof solidSchema>>;
  identities: Record<string, z.infer<typeof identitySchema>>;
}
function sourceNumbers(text: string, relative: string) {
  const fields = [...text.matchAll(/\bBrickLink\s+(?<field>[^,;\n]+)/giu)].map((match) =>
    (match.groups?.field ?? "").trim(),
  );
  if (fields.some((field) => !/^[a-z0-9_-]+$/iu.test(field))) {
    throw new Error(`Unreviewed BrickLink keyword syntax: ${relative}`);
  }
  return [...new Set(fields)].toSorted();
}
async function readKeywords(library: string, relative: string) {
  const bytes = await Bun.file(path.join(library, relative)).bytes();
  const lines = new TextDecoder().decode(bytes).split(/\r\n|\r|\n/u);
  const keywords = lines.filter((line) => line.startsWith("0 !KEYWORDS "));
  const text = keywords.join("\n");
  const rbIds = [...text.matchAll(/\bRebrickable\s+(?<id>[a-z0-9_-]+)/giu)].map(
    (match) => match.groups?.id,
  );
  if (
    !lines.some((line) =>
      /^0 !LICENSE Licensed under (?:CC BY 2\.0 and )?CC BY 4\.0 : see CAreadme\.txt$/u.test(line),
    )
  ) {
    throw new Error(`Unreviewed LDraw license: ${relative}`);
  }
  const sourceIds = sourceNumbers(text, relative);
  return {
    rbIds,
    sourceIds,
    evidence: {
      source: "ldraw-official-keywords",
      path: relative,
      url: `https://library.ldraw.org/library/official/${relative}`,
      sha256: new Bun.CryptoHasher("sha256").update(bytes).digest("hex"),
      author: lines
        .filter((line) => line.startsWith("0 Author: "))
        .map((line) => line.slice("0 Author: ".length))
        .join("\n"),
      license: "CC BY 4.0",
      keywords,
      source_bricklink_ids: sourceIds,
      catalog_validation: { status: "not-independently-checked" },
    },
  };
}

type Evidence = Record<string, unknown>;
interface Result {
  ids?: string[];
  reason?: string;
  provenance?: Evidence;
}
interface Part {
  id: string;
  geometry: z.infer<typeof geometrySchema>;
  keywords: Awaited<ReturnType<typeof readKeywords>>;
}

function checkGeometry({ geometry, id }: Part, solid: z.infer<typeof solidSchema>) {
  for (const key of [
    "ldraw_part_id",
    "dimensions_studs",
    "height_ldu",
    "top_connection",
  ] as const) {
    if (!isDeepStrictEqual(geometry[key], solid[key])) {
      throw new Error(`Solid geometry changed since the BrickLink review: ${id}`);
    }
  }
}
function selectPart(part: Part, review: Reviews): Result {
  const {
    geometry,
    keywords: { sourceIds: ids },
    keywords,
    id,
  } = part;
  if (geometry.decorated === true) {
    if (keywords.rbIds.includes(id) && ids.length > 0) {
      return { ids, provenance: keywords.evidence };
    }
    return { reason: "Selected official LDraw file has no explicit RB/BL crosswalk." };
  }
  return selectSolid(part, review.solids[id]);
}

function selectSolid(part: Part, solid: z.infer<typeof solidSchema> | undefined): Result {
  const { keywords } = part;
  const ids = keywords.sourceIds;
  const provenance = {
    ...keywords.evidence,
    rebrickable_identity: "reviewed regular-part geometry registry",
  };
  if (ids.length > 0) {
    return { ids, provenance };
  }
  if (!solid) {
    return { reason: "No reviewed solid-part identity mapping." };
  }
  checkGeometry(part, solid);
  return {
    ids: solid.bricklink_ids,
    provenance: {
      ...provenance,
      source: "bricklink-catalog-solid-review",
      review: solid,
      catalog_validation: { status: "reviewed", review: solid },
    },
  };
}

async function mapPart(row: CatalogPart, library: string, review: Reviews): Promise<Result> {
  const id = row.part_id;
  const geometry = geometrySchema.parse(JSON.parse(row.geometry));
  const relative = `parts/${geometry.ldraw_part_id}`;
  const keywords = await readKeywords(library, relative);
  const part = { id, geometry, keywords };
  return applyReview(part, selectPart(part, review), review.identities[id]);
}

function applyReview(
  part: Part,
  selected: Result,
  identity: z.infer<typeof identitySchema> | undefined,
): Result {
  const { ids, provenance } = selected;
  if (!ids || !provenance) {
    return selected;
  }
  if (identity) {
    if (
      part.keywords.evidence.path !== identity.path ||
      !isDeepStrictEqual(ids, identity.source_bricklink_ids)
    ) {
      throw new Error(`LDraw identity changed since the BrickLink review: ${part.id}`);
    }
    return {
      ids: identity.bricklink_ids,
      provenance: { ...provenance, catalog_validation: { status: "reviewed", review: identity } },
    };
  }
  if (ids.some((item) => /^2431pb[0-9]{1,3}[a-zA-Z]*$/u.test(item))) {
    return {
      provenance: { ...provenance, catalog_validation: { status: "unresolved-short-2431-id" } },
      reason:
        "LDraw BrickLink hint requires an exact catalog identity review; shortened 2431 print IDs are not exported.",
    };
  }
  return { ids, provenance };
}

export async function mapParts(rows: CatalogPart[], library: string, review: Reviews) {
  const parts = new Map<string, string[]>();
  const unmapped = new Map<string, string>();
  const evidence = new Map<string, Evidence>();
  await Promise.all(
    rows.map(async (row) => {
      const result = await mapPart(row, library, review);
      if (result.ids) {
        parts.set(row.part_id, result.ids);
      }
      if (result.reason !== undefined) {
        unmapped.set(row.part_id, result.reason);
      }
      if (result.provenance) {
        evidence.set(row.part_id, result.provenance);
      }
    }),
  );
  return {
    parts: Object.fromEntries(parts),
    unmapped_parts: Object.fromEntries(unmapped),
    evidence: Object.fromEntries(evidence),
  };
}
