import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useImperativeHandle,
  useLayoutEffect,
  type Ref,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import {
  moveCrop,
  resizeCrop,
  type CropCorner,
  type ImageCropRect,
  type ImageDimensions,
} from "../lib/image-crop";

type Props = {
  src: string;
  dimensions: ImageDimensions | null;
  crop: ImageCropRect | null;
  onLoad: (dimensions: ImageDimensions) => void;
  onError?: () => void;
  onChange: (crop: ImageCropRect) => void;
  onCropDirty?: () => void;
  finishCropRef?: Ref<() => void>;
  onInteractionStart: () => void;
  onInteractionEnd: () => void;
};

const corners: CropCorner[] = [
  "top-left",
  "top-right",
  "bottom-left",
  "bottom-right",
];

export function ImageCrop({
  src,
  dimensions,
  crop,
  onLoad,
  onError,
  onChange,
  onCropDirty,
  finishCropRef,
  onInteractionStart,
  onInteractionEnd,
}: Props) {
  const instructions = useId();
  const stage = useRef<HTMLDivElement>(null);
  const layout = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const moveRegion = useRef<HTMLDivElement>(null);
  const handles = useRef<HTMLDivElement>(null);
  const displaySize = useRef({ width: 0, height: 0 });

  const show = useCallback((rect: ImageCropRect) => {
    const size = displaySize.current;
    // Leave a 44px move target between the 22px inner halves of the handles.
    const compact =
      size.width > 0 &&
      size.height > 0 &&
      (rect.width * size.width < 88 || rect.height * size.height < 88);
    layout.current?.classList.toggle("compact", compact);
    const position = {
      left: `${rect.x * 100}%`,
      top: `${rect.y * 100}%`,
      width: `${rect.width * 100}%`,
      height: `${rect.height * 100}%`,
    };
    for (const part of [frame.current, moveRegion.current, handles.current]) {
      if (!part) continue;
      if (part === handles.current && compact) part.removeAttribute("style");
      else Object.assign(part.style, position);
    }
  }, []);
  const drag = useRef<{
    pointerId: number;
    target: HTMLButtonElement;
    x: number;
    y: number;
    bounds: DOMRect;
    crop: ImageCropRect;
    dimensions: ImageDimensions;
    latest: ImageCropRect;
    dirty: boolean;
    frame: number | null;
    corner?: CropCorner;
  } | null>(null);
  useLayoutEffect(() => {
    if (crop) show(drag.current?.latest ?? crop);
    const element = stage.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      displaySize.current = entry.contentRect;
      if (crop) show(drag.current?.latest ?? crop);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [crop, show]);
  const handlers = useRef({ onChange, onInteractionEnd });
  useLayoutEffect(() => {
    handlers.current = { onChange, onInteractionEnd };
  }, [onChange, onInteractionEnd]);
  const finish = useCallback(() => {
    const active = drag.current;
    if (!active) return;
    drag.current = null;
    if (active.frame !== null) cancelAnimationFrame(active.frame);
    if (active.target.hasPointerCapture?.(active.pointerId))
      active.target.releasePointerCapture(active.pointerId);
    if (active.dirty) {
      show(active.latest);
      handlers.current.onChange(active.latest);
    }
    handlers.current.onInteractionEnd();
  }, [show]);
  useImperativeHandle(finishCropRef, () => finish, [finish]);
  useEffect(() => {
    window.addEventListener("blur", finish);
    window.addEventListener("resize", finish);
    return () => {
      window.removeEventListener("blur", finish);
      window.removeEventListener("resize", finish);
      finish();
    };
  }, [finish, src]);

  function start(event: PointerEvent<HTMLButtonElement>, corner?: CropCorner) {
    if (
      !crop ||
      !dimensions ||
      event.button !== 0 ||
      event.isPrimary === false ||
      drag.current
    )
      return;
    const bounds = stage.current?.getBoundingClientRect();
    if (!bounds?.width || !bounds.height) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      pointerId: event.pointerId,
      target: event.currentTarget,
      x: event.clientX,
      y: event.clientY,
      bounds,
      crop,
      dimensions,
      corner,
      latest: crop,
      dirty: false,
      frame: null,
    };
    onInteractionStart();
  }

  function move(event: PointerEvent<HTMLButtonElement>) {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    const dx =
      ((event.clientX - active.x) / active.bounds.width) *
      active.dimensions.width;
    const dy =
      ((event.clientY - active.y) / active.bounds.height) *
      active.dimensions.height;
    const next = active.corner
      ? resizeCrop(active.crop, active.dimensions, active.corner, dx, dy)
      : moveCrop(active.crop, active.dimensions, dx, dy);
    const old = active.latest;
    if (
      next.x === old.x &&
      next.y === old.y &&
      next.width === old.width &&
      next.height === old.height
    )
      return;
    active.latest = next;
    if (!active.dirty) {
      active.dirty = true;
      onCropDirty?.();
    }
    if (active.frame === null)
      active.frame = requestAnimationFrame(() => {
        active.frame = null;
        show(active.latest);
      });
  }

  function keys(event: KeyboardEvent<HTMLButtonElement>, corner?: CropCorner) {
    if (!crop || !dimensions || drag.current) return;
    const step = event.shiftKey ? 10 : 1;
    const dx =
      event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
    const dy =
      event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0;
    if (!dx && !dy) return;
    event.preventDefault();
    event.stopPropagation();
    onChange(
      corner
        ? resizeCrop(crop, dimensions, corner, dx, dy)
        : moveCrop(crop, dimensions, dx, dy),
    );
    onInteractionEnd();
  }

  function controls(corner?: CropCorner) {
    return {
      onPointerDown: (event: PointerEvent<HTMLButtonElement>) =>
        start(event, corner),
      onPointerMove: move,
      onPointerUp: (event: PointerEvent<HTMLButtonElement>) => {
        if (drag.current?.pointerId !== event.pointerId) return;
        move(event);
        finish();
      },
      onPointerCancel: (event: PointerEvent<HTMLButtonElement>) => {
        if (drag.current?.pointerId === event.pointerId) finish();
      },
      onLostPointerCapture: (event: PointerEvent<HTMLButtonElement>) => {
        if (drag.current?.pointerId === event.pointerId) finish();
      },
      onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) =>
        keys(event, corner),
      "aria-describedby": instructions,
      style: { touchAction: "none" },
    };
  }

  return (
    <div className="image-crop-editor">
      <p id={instructions} className="sr-only">
        Drag the crop or its corners. Use arrow keys; hold Shift for larger
        steps.
      </p>
      <div ref={layout} className="image-crop-layout">
        <div ref={stage} className="image-crop-stage">
          <img
            src={src}
            alt="Source image"
            width={dimensions?.width ?? 1}
            height={dimensions?.height ?? 1}
            draggable={false}
            className="image-crop-source"
            onError={onError}
            onLoad={(event) => {
              const image = event.currentTarget;
              if (image.naturalWidth && image.naturalHeight)
                onLoad({
                  width: image.naturalWidth,
                  height: image.naturalHeight,
                });
            }}
          />
          {crop && dimensions && (
            <>
              <div className="image-crop-clip" aria-hidden="true">
                <div ref={frame} className="image-crop-frame" />
              </div>
              <div ref={moveRegion} className="image-crop-move-region">
                <button
                  type="button"
                  className="image-crop-move"
                  aria-label="Move crop"
                  {...controls()}
                />
              </div>
            </>
          )}
        </div>
        {crop && dimensions && (
          <div ref={handles} className="image-crop-corners">
            <p>Drag a corner control to resize, or use its arrow keys.</p>
            {corners.map((corner) => (
              <button
                key={corner}
                type="button"
                className={`image-crop-handle ${corner}`}
                aria-label={`Resize crop ${corner.replace("-", " ")}`}
                {...controls(corner)}
              >
                <span>{corner.replace("-", " ")}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
