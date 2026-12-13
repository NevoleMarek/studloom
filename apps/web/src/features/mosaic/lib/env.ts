export function getPublicApiUrl(): string {
  const base =
    import.meta.env.VITE_API_URL ||
    import.meta.env.NEXT_PUBLIC_API_URL ||
    window.location.origin;
  return base.replace(/\/$/, "");
}

/**
 * Base URL for mosaic thumbnails (CDN in production). Empty string uses same-origin paths under /public.
 */
export function getAssetBaseUrl(): string {
  return (
    import.meta.env.VITE_ASSET_BASE_URL ??
    import.meta.env.NEXT_PUBLIC_ASSET_BASE_URL ??
    ""
  ).replace(/\/$/, "");
}

/** File extension for pipeline thumbnails under /mosaic-assets/{part}/{color}.{ext} */
export function getMosaicThumbExtension(): string {
  return (
    import.meta.env.VITE_MOSAIC_THUMB_EXT ??
    import.meta.env.NEXT_PUBLIC_MOSAIC_THUMB_EXT ??
    "svg"
  );
}
