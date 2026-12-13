import { useCallback, useState } from "react";
import { paintArtworkSamples } from "./artwork-samples";
import { getPublicApiUrl } from "../lib/env";
import type {
  MosaicPlacement,
  TileArtwork,
  TileCatalogEntry,
} from "../lib/mosaic-types";

type Props = {
  entry: TileCatalogEntry;
  rotation?: MosaicPlacement["rotation"];
};

export function PieceArtwork({ entry, rotation = 0 }: Props) {
  if (!entry.artwork) return null;
  return (
    <PrintImage
      key={entry.artwork.image_url}
      artwork={entry.artwork}
      label={entry.part_name}
      rotation={rotation}
    />
  );
}

function PrintImage({
  artwork,
  rotation,
  label,
}: {
  artwork: TileArtwork;
  rotation: MosaicPlacement["rotation"];
  label: string;
}) {
  const [loaded, setLoaded] = useState(false);
  const drawSamples = useCallback(
    (canvas: HTMLCanvasElement | null) => {
      if (canvas) paintArtworkSamples(canvas, artwork);
    },
    [artwork],
  );
  const source = artwork.image_url.startsWith("/")
    ? `${getPublicApiUrl()}${artwork.image_url}`
    : artwork.image_url;
  const quarterTurn = rotation === 90 || rotation === 270;
  const style = {
    left: "50%",
    top: "50%",
    width: `${quarterTurn ? (artwork.width / artwork.height) * 100 : 100}%`,
    height: `${quarterTurn ? (artwork.height / artwork.width) * 100 : 100}%`,
    transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
  };
  return (
    <>
      {!loaded && (
        <canvas
          aria-hidden="true"
          ref={drawSamples}
          className="pointer-events-none absolute max-w-none"
          style={style}
        />
      )}
      <img
        src={source}
        width={artwork.width * 128}
        height={artwork.height * 128}
        alt={`${label} printed artwork`}
        draggable={false}
        onLoad={() => setLoaded(true)}
        onError={() => setLoaded(false)}
        className="pointer-events-none absolute max-w-none select-none"
        style={{ ...style, opacity: loaded ? 1 : 0 }}
      />
    </>
  );
}
