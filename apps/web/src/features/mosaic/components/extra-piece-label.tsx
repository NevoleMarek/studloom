import type { TileCatalogEntry } from "../lib/mosaic-types";
import { PieceShape } from "./piece-shape";
import styles from "./extra-pieces-panel.module.css";

export function PieceLabel({ entry }: { entry: TileCatalogEntry }) {
  const [width, height] = entry.dimensions_studs ?? [1, 1];
  return (
    <span className={styles.piece}>
      <span aria-hidden="true" className={styles.preview}>
        <span
          style={{
            width: `${Math.min(100, (100 * width) / height)}%`,
            aspectRatio: `${width} / ${height}`,
          }}
        >
          <PieceShape entry={entry} width={width} height={height} />
        </span>
      </span>
      <span>
        <strong>{entry.part_name}</strong>
        <span className="secondary-text block">
          Part {entry.part_id} · {entry.color_name} ({entry.color_id})
        </span>
      </span>
    </span>
  );
}
