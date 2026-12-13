import { useCallback, useEffect, useState, type CSSProperties } from "react";

export function useCollectionsWidth() {
  const [viewport, setViewport] = useState({ width: 0, rem: 16 });
  const [preferred, setPreferred] = useState<number | null>(null);
  useEffect(() => {
    const resize = () =>
      setViewport({
        width: window.innerWidth,
        rem:
          parseFloat(getComputedStyle(document.documentElement).fontSize) || 16,
      });
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  const min = 720;
  // Leave room for the settings sidebar and at least 480px of mosaic workspace.
  const max = Math.max(
    min,
    Math.floor(
      Math.min(viewport.width * 0.6, viewport.width - 17 * viewport.rem - 480),
    ),
  );
  const clamp = useCallback(
    (value: number) => Math.min(max, Math.max(min, value)),
    [max],
  );
  const resize = useCallback(
    (value: number) => setPreferred(clamp(value)),
    [clamp],
  );
  const width = clamp(preferred ?? 720);
  return {
    width,
    min,
    max,
    enabled: viewport.width >= 17 * viewport.rem + 480 + min,
    clamp,
    resize,
    style: { "--collections-width": `${width}px` } as CSSProperties,
  };
}

export type CollectionsWidth = ReturnType<typeof useCollectionsWidth>;
