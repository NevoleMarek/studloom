import { Database } from "bun:sqlite";
import path from "node:path";
import { parseArgs } from "node:util";
import { z } from "zod";
import { colorSchema, identitySchema, reviews, solidSchema } from "./mapping-inputs";
import { type CatalogPart, mapParts } from "./mapping-parts";
import {
  catalog as catalogSource,
  colors as colorSource,
  identities,
  ldraw,
  solids,
} from "./mapping-sources";

const data = path.join(import.meta.dir, "data");

async function sha256(file: string) {
  const bytes = await Bun.file(file).bytes();
  return new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
}

function readCatalog(file: string) {
  using database = new Database(file, { readonly: true });
  const meta = database.query<{ revision: string }, []>("SELECT revision FROM catalog_meta").get();
  if (!meta) {
    throw new Error("Catalog revision missing");
  }
  const parts = database
    .query<CatalogPart, []>(
      "SELECT part_id,geometry FROM parts WHERE compatibility='supported' ORDER BY part_id",
    )
    .all();
  return { revision: meta.revision, parts };
}

async function loadReview<T extends z.ZodType>(name: string, schema: T) {
  const file = path.join(data, "bricklink-sources", name);
  const [review, hash] = await Promise.all([reviews(file, schema), sha256(file)]);
  return {
    parts: review.parts,
    metadata: { method: review.method, reviewed_at: review.reviewed_at, sha256: hash },
  };
}

function mapColors(rows: z.infer<typeof colorSchema>["colours"]) {
  const colors = new Map<string, number[]>();
  const colorEvidence = new Map<string, object>();
  for (const row of rows.filter((entry) => entry.bricklinkId !== null)) {
    const key = String(row.rebrickableId);
    const id = row.bricklinkId;
    if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0) {
      throw new Error(`Invalid BrickLink color ID: ${key}`);
    }
    colors.set(
      key,
      [...new Set([...(colors.get(key) ?? []), id])].toSorted((left, right) => left - right),
    );
    colorEvidence.set(key, {
      source: "tabotter-published-color-crosswalk",
      rebrickable_name: row.name,
      bricklink_name: row.bricklinkName,
    });
  }

  return { colors: Object.fromEntries(colors), evidence: Object.fromEntries(colorEvidence) };
}

interface Inputs {
  catalog: string;
  library: string;
  colorCrosswalk: string;
  version: string;
}

async function readColorFile(file: string) {
  return colorSchema.parse(await Bun.file(file).json());
}

export async function buildMappings(inputs: Inputs) {
  const snapshot = readCatalog(inputs.catalog);
  const [audit, review, colorJson, colorHash, catalogHash] = await Promise.all([
    loadReview("solid-parts-reviewed.json", solidSchema),
    loadReview("catalog-ids-reviewed.json", identitySchema),
    readColorFile(inputs.colorCrosswalk),
    sha256(inputs.colorCrosswalk),
    sha256(inputs.catalog),
  ]);
  const source = colorJson;
  const parts = await mapParts(snapshot.parts, inputs.library, {
    solids: audit.parts,
    identities: review.parts,
  });
  const colors = mapColors(source.colours);
  return {
    version: inputs.version,
    parts: parts.parts,
    colors: colors.colors,
    unmapped_parts: parts.unmapped_parts,
    provenance: { parts: parts.evidence, colors: colors.evidence },
    sources: [
      { ...identities, ...review.metadata },
      ldraw,
      { ...solids, ...audit.metadata },
      {
        ...colorSource,
        attribution: `TabOtter; ${source.creditText}`,
        license: source.licence,
        published_at: source.generatedAt,
        sha256: colorHash,
        upstream_claim: source.source.crosswalk,
      },
      { ...catalogSource, revision: snapshot.revision, sha256: catalogHash },
    ],
  };
}
// The released crosswalk uses lexicographic key order (including numeric IDs)
// And ASCII escapes. JSON.stringify's ordinary object order sorts array indices numerically.
export function formatMappings(value: object) {
  const keys = new Set<string>();
  JSON.stringify(value, (key, item: unknown) => {
    keys.add(key);
    return item;
  });
  return `${JSON.stringify(value, [...keys].toSorted(), 2).replaceAll(/[^ -~\n]/gu, (character) =>
    character
      .split("")
      .map((unit) => String.raw`\u${unit.codePointAt(0)?.toString(16).padStart(4, "0")}`)
      .join(""),
  )}\n`;
}

async function main() {
  const { values } = parseArgs({
    options: {
      help: { type: "boolean", short: "h" },
      catalog: { type: "string" },
      "ldraw-library": { type: "string" },
      "color-crosswalk": { type: "string" },
      version: { type: "string" },
      output: { type: "string", default: path.join(data, "bricklink-mappings.json") },
    },
  });
  if (values.help === true) {
    process.stdout.write(
      "Usage: build:bricklink-mappings --catalog FILE --ldraw-library DIR --color-crosswalk FILE --version VERSION [--output FILE] [-h | --help]\n",
    );
    return;
  }
  const fields = z
    .object({
      catalog: z.string(),
      library: z.string(),
      colorCrosswalk: z.string(),
      version: z.string(),
    })
    .parse({
      catalog: values.catalog,
      version: values.version,
      library: values["ldraw-library"],
      colorCrosswalk: values["color-crosswalk"],
    });
  const built = await buildMappings(fields);
  await Bun.write(values.output, formatMappings(built));
}

if (import.meta.main) {
  await main();
}
