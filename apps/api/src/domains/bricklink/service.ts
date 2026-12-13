import {
  type BrickLinkExport,
  type BrickLinkItem,
  type BrickLinkMappings,
  type ExtraPieceQuantity,
  type MosaicResponse,
  brickLinkMappingsSchema,
} from "@lego-art/shared";
import rawMappings from "./data/bricklink-mappings.json";

let cachedMappings: BrickLinkMappings | undefined;

function getMappings() {
  cachedMappings ??= brickLinkMappingsSchema.parse(rawMappings);
  return cachedMappings;
}

class Quantities {
  public readonly rows = new Map<string, BrickLinkItem>();
  public total = 0;

  public add(part_id: string, color_id: number, quantity: number) {
    const key = `${part_id}:${color_id}`;
    const row = this.rows.get(key);
    if (row) {
      row.quantity += quantity;
    } else {
      this.rows.set(key, { part_id, color_id, quantity });
    }
    this.total += quantity;
  }

  public sorted() {
    return [...this.rows.values()].toSorted((left, right) => {
      if (left.part_id === right.part_id) {
        return left.color_id - right.color_id;
      }
      return left.part_id < right.part_id ? -1 : 1;
    });
  }
}

function candidates<T>(entries: T[] | undefined, name: string, reasons: string[]) {
  const values = new Set(Array.isArray(entries) ? entries : []);
  if (values.size === 1) {
    return values.values().next().value ?? null;
  }
  const reason = values.size === 0 ? "Missing" : "Ambiguous";
  reasons.push(`${reason} BrickLink ${name} mapping`);
  return null;
}

function countPieces(
  placements: MosaicResponse["placements"],
  extras: readonly ExtraPieceQuantity[],
) {
  const physical = new Quantities();
  for (const piece of placements) {
    physical.add(piece.p, piece.c, 1);
  }
  for (const row of extras) {
    physical.add(row.part_id, row.color_id, row.quantity);
  }
  return physical;
}

function mapQuantities(physical: Quantities, mappings: BrickLinkMappings) {
  const mapped = new Quantities();
  const omissions: BrickLinkExport["omissions"] = [];
  for (const row of physical.sorted()) {
    const reasons: string[] = [];
    const part = candidates(mappings.parts[row.part_id], "part", reasons);
    const color = candidates(mappings.colors[String(row.color_id)], "color", reasons);
    if (part === null || color === null) {
      omissions.push({ ...row, reasons });
    } else {
      mapped.add(part, color, row.quantity);
    }
  }
  return { mapped, omissions };
}

export function buildBrickLinkExport(
  mosaic: Pick<MosaicResponse, "id" | "placements">,
  extras: readonly ExtraPieceQuantity[] = [],
  mappings = getMappings(),
): BrickLinkExport {
  const physical = countPieces(mosaic.placements, extras);
  const { mapped, omissions } = mapQuantities(physical, mappings);
  return {
    mosaic_id: mosaic.id,
    mapping_version: mappings.version,
    sources: mappings.sources,
    total_pieces: physical.total,
    mapped_pieces: mapped.total,
    total_rows: physical.rows.size,
    mapped_rows: physical.rows.size - omissions.length,
    items: mapped.sorted(),
    omissions,
  };
}

export function wantedListXml(report: BrickLinkExport) {
  if (report.items.length === 0) {
    return "<INVENTORY />";
  }
  const items = report.items.map(({ part_id, color_id, quantity }) => {
    const part = part_id.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    return `<ITEM><ITEMTYPE>P</ITEMTYPE><ITEMID>${part}</ITEMID><COLOR>${color_id}</COLOR><MINQTY>${quantity}</MINQTY></ITEM>`;
  });
  return `<INVENTORY>${items.join("")}</INVENTORY>`;
}

function csvField(value: string) {
  return /[,"\r\n]/u.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

export function omissionsCsv(report: BrickLinkExport) {
  const lines = ["Catalog part,Catalog color,Physical quantity,Reason"];
  for (const row of report.omissions) {
    lines.push(
      [csvField(row.part_id), row.color_id, row.quantity, csvField(row.reasons.join("; "))].join(
        ",",
      ),
    );
  }
  return `${lines.join("\r\n")}\r\n`;
}
