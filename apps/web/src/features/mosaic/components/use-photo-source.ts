import { useEffect, useRef, useState } from "react";
import type { ImageDimensions } from "../lib/image-crop";

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
export function uploadIssue(file: File) {
  if (!file.type.match(/^image\/(jpeg|png|webp)$/))
    return "Choose a JPEG, PNG or WebP image.";
  if (file.size > MAX_UPLOAD_BYTES) return "Upload must be 25 MiB or smaller.";
  return null;
}

export async function decodePhoto(url: string): Promise<ImageDimensions> {
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw new Error();
  } catch {
    throw new Error("Choose a valid JPEG, PNG or WebP image.");
  }
  if (image.naturalWidth * image.naturalHeight > 16_000_000)
    throw new Error("Choose an image with 16 megapixels or fewer.");
  return { width: image.naturalWidth, height: image.naturalHeight };
}

export function usePhotoSource(
  initial: File | null | undefined,
  commit: (file: File, dimensions: ImageDimensions) => void,
) {
  const [thumbnail, setThumbnail] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const latest = useRef<symbol | null>(null);
  const displayed = useRef<string | null>(null);
  useEffect(() => {
    if (initial) {
      displayed.current = URL.createObjectURL(initial);
      setThumbnail(displayed.current);
    }
    return () => {
      latest.current = null;
      if (displayed.current) URL.revokeObjectURL(displayed.current);
      displayed.current = null;
    };
  }, [initial]);

  async function replaceImage(
    file?: File,
    {
      isCurrent,
      beforeCommit,
    }: { isCurrent?: () => boolean; beforeCommit?: () => void } = {},
  ) {
    if (!file) return;
    const candidate = Symbol();
    latest.current = candidate;
    const issue = uploadIssue(file);
    setPhotoError(issue);
    if (issue) return;
    const url = URL.createObjectURL(file);
    try {
      const dimensions = await decodePhoto(url);
      if (candidate !== latest.current || isCurrent?.() === false) return;
      beforeCommit?.();
      commit(file, dimensions);
      if (displayed.current) URL.revokeObjectURL(displayed.current);
      displayed.current = url;
      setThumbnail(url);
    } catch (error) {
      if (candidate === latest.current && isCurrent?.() !== false)
        setPhotoError(
          error instanceof Error ? error.message : "Could not load this image.",
        );
    } finally {
      if (displayed.current !== url) URL.revokeObjectURL(url);
    }
  }
  return { thumbnail, photoError, setPhotoError, replaceImage };
}
