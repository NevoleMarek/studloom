import { guideRegion, type GuideRegion } from "./build-guide-plan";
import { type Bounds, GUIDE_COS } from "./isometric-geometry";

type Frame = { width: number; height: number };
export function coverDetailBounds(
  artwork: Bounds,
  start: { x: number; y: number },
  frame: Frame,
  pitch: number,
): Bounds {
  const width = Math.min(artwork.maxX - artwork.minX, frame.width / pitch);
  const height = Math.min(artwork.maxY - artwork.minY, frame.height / pitch);
  const minX = Math.max(
    artwork.minX,
    Math.min(artwork.maxX - width, start.x + 0.5 - width / 2),
  );
  const minY = Math.max(
    artwork.minY,
    Math.min(artwork.maxY - height, (start.y + 0.5) * GUIDE_COS - height / 2),
  );
  return { minX, minY, maxX: minX + width, maxY: minY + height };
}

export function guidePitch(region: GuideRegion, frame: Frame, rise: number) {
  return Math.min(
    frame.width / region.width,
    frame.height / (region.height * GUIDE_COS + rise),
  );
}

/** Choose a stud-aligned camera. Nearby steps can share the same print raster. */
export function placementCamera(
  window: GuideRegion,
  work: GuideRegion,
  frame: Frame,
  rise: number,
): GuideRegion {
  const left = Math.max(window.x, work.x - 2);
  const top = Math.max(window.y, work.y - 2 - Math.ceil(rise / GUIDE_COS));
  const right = Math.min(window.x + window.width, work.x + work.width + 2);
  const bottom = Math.min(window.y + window.height, work.y + work.height + 2);
  // The window starts and ends on physical plate boundaries. Pin each axis
  // to the closer end, so two real edges meet in every enlarged view.
  const fromLeft = right - window.x <= window.x + window.width - left;
  const fromTop = bottom - window.y <= window.y + window.height - top;
  const fullPitch = guidePitch(window, frame, rise);
  const pitch = fullPitch * 2.25;
  const rows = Math.max(
    14,
    Math.floor((frame.height / pitch - rise) / GUIDE_COS),
  );
  const height = Math.min(
    window.height,
    Math.max(
      rows,
      fromTop ? bottom - window.y : window.y + window.height - top,
    ),
  );
  const width = Math.min(
    window.width,
    Math.max(
      Math.ceil(((rows * GUIDE_COS + rise) * frame.width) / frame.height),
      fromLeft ? right - window.x : window.x + window.width - left,
    ),
  );
  const view = {
    x: fromLeft ? window.x : window.x + window.width - width,
    y: fromTop ? window.y : window.y + window.height - height,
    width,
    height,
  };
  if (guidePitch(view, frame, rise) >= fullPitch * 1.3) return view;
  return window;
}

// Keep a run of steps at one scale and origin as long as every piece and its
// surrounding studs fit an enlarged view. A wide step gets its own full frame.
export function placementCameras(
  steps: readonly { windowId: string; region: GuideRegion }[],
  windows: ReadonlyMap<string, { region: GuideRegion }>,
  frame: Frame,
  rise: number,
) {
  const cameras: GuideRegion[] = [];
  while (cameras.length < steps.length) {
    const first = steps[cameras.length];
    const window = windows.get(first.windowId)!.region;
    // Show all physical plate edges when a builder first enters a window.
    if (steps[cameras.length - 1]?.windowId !== first.windowId) {
      cameras.push(window);
      continue;
    }
    let work = first.region;
    let region = placementCamera(window, work, frame, rise);
    let end = cameras.length + 1;
    while (
      region !== window &&
      end < steps.length &&
      steps[end].windowId === first.windowId
    ) {
      const union = guideRegion([work, steps[end].region]);
      const candidate = placementCamera(window, union, frame, rise);
      if (candidate === window) break;
      work = union;
      region = candidate;
      end++;
    }
    while (cameras.length < end) cameras.push(region);
  }
  return cameras;
}
