import { useEffect, useId, useRef, useState } from "react";
import { BuildGuideStartMap } from "./build-guide-start-map";
import { MAX_GUIDE_TITLE_LENGTH } from "../lib/mosaic-project";
import type { CroppedPhoto } from "../lib/image-crop";
import type { ExtraPiece, MosaicResponse } from "../lib/mosaic-types";

export function BuildGuideDownload({
  mosaic,
  photo,
  disabled = false,
  extras,
  initialTitle = "",
  onTitleChange,
  initialStart,
  onStartChange,
}: {
  mosaic: MosaicResponse;
  photo?: CroppedPhoto;
  disabled?: boolean;
  extras?: ExtraPiece[];
  initialTitle?: string;
  onTitleChange?: (title: string) => void;
  initialStart?: { x: number; y: number } | null;
  onStartChange?: (start: { x: number; y: number }) => void;
}) {
  const [panel, setPanel] = useState<"unopened" | "open" | "closed">(
    "unopened",
  );
  const [title, setTitle] = useState(initialTitle);
  const open = panel === "open" && !disabled;
  const [start, setStart] = useState(initialStart ?? { x: 0, y: 0 });
  const [draft, setDraft] = useState({
    x: String(start.x + 1),
    y: String(start.y + 1),
  });
  const errorsId = useId();
  const [touched, setTouched] = useState({ x: false, y: false });
  function coordinate(axis: "x" | "y") {
    const value = Number(draft[axis]);
    const max = axis === "x" ? mosaic.width : mosaic.height;
    return Number.isInteger(value) && value >= 1 && value <= max
      ? value - 1
      : null;
  }
  function changeStart(next: { x: number; y: number }) {
    if (next.x === start.x && next.y === start.y) return;
    setStart(next);
    onStartChange?.(next);
  }
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const controller = useRef<AbortController | null>(null);
  const current = useRef({ mosaic, disabled, extras, photo });
  current.current = { mosaic, disabled, extras, photo };
  useEffect(() => {
    if (disabled) controller.current?.abort();
    return () => controller.current?.abort();
  }, [disabled, mosaic, extras, photo]);
  async function download() {
    if (disabled || controller.current) return;
    const x = coordinate("x");
    const y = coordinate("y");
    if (x === null || y === null) return;
    const selected = { x, y };
    changeStart(selected);
    const abort = new AbortController();
    controller.current = abort;
    setBusy(true);
    setError("");
    setProgress("Preparing PDF…");
    try {
      const { createBuildGuidePdf } = await import("./build-guide-pdf");
      const bytes = await createBuildGuidePdf(mosaic, selected, {
        artworkTitle: title,
        extras,
        photo,
        signal: abort.signal,
        onArtworkProgress: (loaded, total) =>
          setProgress(`Loading artwork ${loaded} of ${total}…`),
        onProgress: (page, total) =>
          setProgress(`Preparing step ${page} of ${total}…`),
      });
      if (
        abort.signal.aborted ||
        current.current.disabled ||
        current.current.extras !== extras ||
        current.current.photo !== photo ||
        current.current.mosaic !== mosaic
      )
        return;
      const url = URL.createObjectURL(
        new Blob([new Uint8Array(bytes)], { type: "application/pdf" }),
      );
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `studloom-${mosaic.id}-build-guide.pdf`;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch (cause) {
      if (!abort.signal.aborted)
        setError(
          cause instanceof Error ? cause.message : "Could not prepare PDF.",
        );
    } finally {
      controller.current = null;
      setBusy(false);
      setProgress("");
    }
  }
  return (
    <div className="guide-download text-sm">
      <div className="guide-trigger-group">
        <button
          type="button"
          className="button secondary"
          disabled={disabled}
          aria-expanded={open}
          aria-describedby={disabled ? undefined : "guide-piece-count"}
          onClick={() => setPanel(open ? "closed" : "open")}
        >
          Build guide PDF
        </button>
        {!disabled && (
          <p id="guide-piece-count" className="text-center">
            {mosaic.placements.length}{" "}
            {mosaic.placements.length === 1 ? "piece" : "pieces"}
          </p>
        )}
      </div>
      {panel !== "unopened" && (
        <div className="guide-options" hidden={!open}>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void download();
            }}
            className="max-w-md space-y-2 rounded border border-zinc-300 bg-white p-3 text-zinc-900"
          >
            <label className="block">
              Manual title (optional)
              <input
                type="text"
                className="field w-full"
                maxLength={MAX_GUIDE_TITLE_LENGTH}
                disabled={busy}
                value={title}
                enterKeyHint="done"
                onChange={(event) => {
                  setTitle(event.target.value);
                  onTitleChange?.(event.target.value);
                }}
              />
            </label>
            <p>Choose where the build starts.</p>
            <BuildGuideStartMap
              mosaic={mosaic}
              start={start}
              busy={busy}
              onChange={(point) => {
                changeStart(point);
                setDraft({ x: String(point.x + 1), y: String(point.y + 1) });
                setTouched({ x: false, y: false });
              }}
            />
            <div className="flex flex-wrap gap-3">
              {(["x", "y"] as const).map((axis) => {
                const label = axis === "x" ? "Column" : "Row";
                const max = axis === "x" ? mosaic.width : mosaic.height;
                const invalid = touched[axis] && coordinate(axis) === null;
                const errorId = `${errorsId}-${axis}`;
                return (
                  <div key={axis}>
                    <label>
                      {label}{" "}
                      <input
                        type="number"
                        inputMode="numeric"
                        enterKeyHint="done"
                        required
                        min={1}
                        max={max}
                        disabled={busy}
                        value={draft[axis]}
                        className="field"
                        style={{ width: "5rem" }}
                        aria-invalid={invalid || undefined}
                        aria-describedby={invalid ? errorId : undefined}
                        onChange={(event) => {
                          setDraft({ ...draft, [axis]: event.target.value });
                        }}
                        onInvalid={() =>
                          setTouched((prev) => ({ ...prev, [axis]: true }))
                        }
                        onBlur={() => {
                          setTouched((prev) => ({ ...prev, [axis]: true }));
                          const value = coordinate(axis);
                          if (value !== null)
                            changeStart({ ...start, [axis]: value });
                        }}
                      />
                    </label>
                    {invalid && (
                      <p id={errorId}>Enter a whole number from 1 to {max}.</p>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                className="button primary"
                disabled={disabled || busy}
              >
                Download PDF
              </button>
              {busy && (
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => controller.current?.abort()}
                >
                  Cancel download
                </button>
              )}
            </div>
            <p role="status">{progress}</p>
            {error && <p role="alert">{error}</p>}
          </form>
        </div>
      )}
    </div>
  );
}
