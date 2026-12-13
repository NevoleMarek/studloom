import { EditorToolbar } from "./editor-toolbar";
import type { ProjectOpen } from "./use-project-recovery";
import { RepetitionLimit } from "./repetition-limit";
import { AdvancedSettings } from "./advanced-settings";
import { ImageWorkspace } from "./image-workspace";
import type { MosaicExample } from "../lib/examples";
import { StarterPresets, loadStarterPieces } from "./starter-presets";
import { BaseplateSettings } from "./baseplate-settings";
import { EditorWorkspace } from "./editor-workspace";
import { PALETTE_REVISION } from "@lego-art/shared";
import { useQuery } from "@tanstack/react-query";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { flushSync } from "react-dom";
import { BrandHeading } from "./brand-heading";
import { usePhotoSource } from "./use-photo-source";
import { useProjectEdits } from "./use-project-edits";
import { useProjectFiles } from "./project-files";
import type { MosaicProject } from "../lib/mosaic-project";
import { RestoredBrickLinkExport, BrickLinkExport } from "./bricklink-export";
import { ExtraPiecesPanel } from "./extra-pieces-panel";
import { MosaicPartsList } from "./mosaic-parts-list";

import { fetchThemeCatalog, generateMosaic } from "../lib/mosaic-api";
import {
  centeredCrop,
  adaptCrop,
  type CroppedPhoto,
  type ImageCropRect,
  type ImageDimensions,
} from "../lib/image-crop";
import { ImageCrop } from "./image-crop";
import { PieceTypeBrush } from "./piece-type-brush";
import {
  emptyPieceTypeMask,
  resizePieceTypeMask,
} from "../lib/piece-type-mask";
import type {
  ExtraPiece,
  MosaicResponse,
  FillStrategy,
  CollectionKey,
  TileCatalogEntry,
} from "../lib/mosaic-types";

import { MosaicView } from "./mosaic-view";
import { BuildGuideDownload } from "./build-guide-download";
import { useCollectionsWidth } from "./use-collections-width";
import { useBasicSelection } from "./basic-selection";
import {
  CollectionsExplorer,
  entryKey,
  sameSelection,
  type SelectedEntry,
} from "./collections-explorer";

import {
  GENERATION_DEBOUNCE_MS,
  matchesSnapshot,
  repetitionIssue,
  validateGeneration,
  type Generation,
  type GenerationInputs,
} from "./generation-inputs";
export function MosaicEditor({
  initial,
  projectOpen,
  onOpen,
}: {
  initial?: MosaicProject;
  projectOpen?: ProjectOpen;
  onOpen: (project: MosaicProject, projectOpen?: ProjectOpen) => void;
}) {
  const { edited, editRevision, captureSaveRevision, hasUnsavedChanges } =
    useProjectEdits();
  const collectionsWidth = useCollectionsWidth();
  const [tab, setTab] = useState(initial?.mosaic ? 2 : 0);
  const [drawer, setDrawer] = useState(false);
  const [changed, setChanged] = useState(initial?.changed ?? false);
  const [invalidField, setInvalidField] = useState<string | null>(null);
  const [capInput, setCapInput] = useState(initial?.capInput ?? "30");
  const restoreSettingsFocus = useRef(false);
  const sidebarRef = useRef<HTMLElement>(null);
  const workspaceRef = useRef<HTMLElement>(null);
  const settingsRef = useRef<HTMLButtonElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  useEffect(() => {
    if (initial) tabRefs.current[initial.mosaic ? 2 : 0]?.focus();
  }, [initial]);
  const fileRef = useRef<HTMLInputElement>(null);
  const [browsedTheme, setBrowsedTheme] = useState<CollectionKey>(
    initial?.browsedTheme ?? "basic",
  );
  const [explorer, setExplorer] = useState(false);
  const collectionsRef = useRef<HTMLButtonElement>(null);
  const [dimensions, setDimensions] = useState<ImageDimensions | null>(
    initial?.dimensions ?? null,
  );
  const dimensionsRef = useRef<ImageDimensions | null>(
    initial?.dimensions ?? null,
  );
  const [crop, setCrop] = useState<ImageCropRect | null>(initial?.crop ?? null);
  const cropRef = useRef<ImageCropRect | null>(initial?.crop ?? null);
  const finishCropRef = useRef<(() => void) | null>(null);
  const cropInteracting = useRef(false);
  const automaticDirty = useRef(false);
  const themes = useQuery({
    queryKey: ["catalog", "themes", PALETTE_REVISION],
    queryFn: fetchThemeCatalog,
  });
  const [file, setFile] = useState<File | null>(initial?.file ?? null);
  const [size, setSize] = useState(String(initial?.size ?? 32));
  const [color32, setColor32] = useState(Number(initial?.color32 ?? 15));
  const swatches = themes.data?.color_swatches;
  const colorId = size === "48" ? 71 : color32;
  const [multiple, setMultiple] = useState(initial?.multiple ?? false);
  const [columns, setColumns] = useState(initial?.columns ?? 1);
  const [rows, setRows] = useState(initial?.rows ?? 1);
  const width = Number(size) * (multiple ? columns : 1);
  const height = Number(size) * (multiple ? rows : 1);
  const area = width * height;
  const [pieceTypeMask, setPieceTypeMask] = useState(
    () => initial?.pieceTypeMask ?? emptyPieceTypeMask(width, height),
  );
  const brush = useRef<MosaicProject["brush"]>(
    initial?.brush ?? { type: "0", size: 1 },
  );
  const guideTitle = useRef(initial?.guideTitle ?? "");
  const guideStart = useRef<MosaicProject["guideStart"]>(
    initial?.guideStart ?? null,
  );
  const brushInteracting = useRef(false);
  const finishBrushStroke = useRef<(() => void) | null>(null);
  const [fillStrategy, setFillStrategy] = useState<FillStrategy>(
    initial?.fillStrategy ?? "balanced",
  );
  const [limitCopies, setLimitCopies] = useState(initial?.limitCopies ?? false);
  const [maxCopies, setMaxCopies] = useState(initial?.maxCopies ?? 30);
  const [selection, setSelection] = useState<SelectedEntry[]>(
    initial?.selection ?? [],
  );
  const [extras, setExtras] = useState<ExtraPiece[]>(initial?.extras ?? []);
  const selectionRef = useRef(selection);
  const selectionRevision = useRef(0);
  const generationRequest = useRef<{
    job: Generation;
    controller: AbortController;
  } | null>(null);
  const [result, setResult] = useState<{
    mosaic: MosaicResponse;
    photo?: CroppedPhoto;
  } | null>(() =>
    initial?.mosaic
      ? {
          mosaic: initial.mosaic,
          photo:
            !initial.changed && initial.file && initial.crop
              ? { file: initial.file, crop: initial.crop }
              : undefined,
        }
      : null,
  );
  const availableEntries = useMemo(() => {
    const entries = new Map<string, TileCatalogEntry>();
    for (const entry of selection) entries.set(entryKey(entry), entry);
    for (const entry of result?.mosaic.catalog_entries ?? [])
      entries.set(entryKey(entry), entry);
    for (const { entry } of extras) entries.set(entryKey(entry), entry);
    return [...entries.values()];
  }, [selection, result, extras]);
  const catalogByKey = useMemo(
    () =>
      new Map(
        result?.mosaic.catalog_entries.map((entry) => [entryKey(entry), entry]),
      ),
    [result],
  );
  const [processing, setProcessing] = useState<Generation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPendingState] = useState<Generation | null>(null);
  const wanted = useRef<Generation | null>(null);
  const setPending = useCallback((job: Generation | null) => {
    wanted.current = job;
    setPendingState(job);
  }, []);
  const selectedCount = selection.length;
  const generationInputs = useRef<GenerationInputs>({
    fillStrategy,
    file,
    size,
    colorId,
    width,
    height,
    limitCopies,
    capInput,
    crop,
    pieceTypeMask,
  });
  const clearResult = useCallback(
    (keepPreview = false) => {
      automaticDirty.current = false;
      setPending(null);
      setChanged(true);
      if (!keepPreview) setResult(null);
      setError(null);
      setInvalidField(null);
    },
    [setPending],
  );

  const queueAutomatic = useCallback(
    (showIssue = true) => {
      const inputs = generationInputs.current;
      const current = selectionRef.current;
      if (
        !automaticDirty.current ||
        cropInteracting.current ||
        brushInteracting.current ||
        !inputs.file ||
        !inputs.crop ||
        !current.length
      )
        return;
      const validation = validateGeneration(inputs, current);
      if ("issue" in validation) {
        if (showIssue) {
          setError(validation.issue.message);
          setInvalidField(validation.issue.field);
        }
        return;
      }
      const active = generationRequest.current?.job ?? null;
      if (matchesSnapshot(active, validation)) {
        setPending(active);
        automaticDirty.current = false;
        return;
      }
      setPending({
        ...validation,
        readyAt: Date.now() + GENERATION_DEBOUNCE_MS,
      });
    },
    [setPending],
  );

  useEffect(() => {
    if (initial && (!initial.mosaic || initial.changed)) {
      automaticDirty.current = true;
      queueAutomatic();
    }
  }, [initial, queueAutomatic]);

  // Publish the whole edit before validating or snapshotting a request.
  const updateGeneration = useCallback(
    (
      patch: Partial<GenerationInputs>,
      { keepPreview = true, showIssue = true } = {},
    ) => {
      edited();
      generationInputs.current = { ...generationInputs.current, ...patch };
      clearResult(keepPreview);
      automaticDirty.current = true;
      queueAutomatic(showIssue);
    },
    [clearResult, queueAutomatic, edited],
  );

  const changeSelection = useCallback(
    (update: (current: SelectedEntry[]) => SelectedEntry[]) => {
      const next = update(selectionRef.current);
      selectionRevision.current++;
      const unchanged = sameSelection(selectionRef.current, next);
      selectionRef.current = next;
      setSelection(next);
      if (unchanged) return;
      updateGeneration({});
    },
    [updateGeneration],
  );

  const basicSelection = useBasicSelection(
    changeSelection,
    selectionRevision,
    initial?.preferences,
    selection,
  );

  const previousPreferences = useRef(basicSelection.preferences);
  useEffect(() => {
    if (previousPreferences.current !== basicSelection.preferences) edited();
    previousPreferences.current = basicSelection.preferences;
  }, [basicSelection.preferences, edited]);

  function snapshot(finish = true): MosaicProject {
    if (finish) {
      finishCropRef.current?.();
      finishBrushStroke.current?.();
    }
    const originNames: MosaicProject["originNames"] = {};
    const themePaths = new Map(
      themes.data?.entries.map((theme) => [
        `theme:${theme.theme_id}`,
        theme.path,
      ]),
    );
    for (const origin of new Set(selection.map((entry) => entry.originScope))) {
      originNames[origin] =
        initial?.originNames[origin] ??
        themePaths.get(origin) ??
        (origin === "basic"
          ? "Basic"
          : origin === "printed"
            ? "Printed"
            : origin);
    }
    return {
      file,
      size: size === "48" ? 48 : 32,
      color32: color32 === 2 ? 2 : 15,
      multiple,
      columns,
      rows,
      fillStrategy,
      limitCopies,
      maxCopies,
      capInput,
      crop: cropRef.current,
      dimensions: dimensionsRef.current,
      pieceTypeMask: generationInputs.current.pieceTypeMask,
      brush: brush.current,
      preferences: basicSelection.preferences,
      extras,
      selection,
      originNames,
      browsedTheme,
      mosaic: result?.mosaic ?? null,
      changed,
      guideTitle: guideTitle.current,
      guideStart: result ? guideStart.current : null,
    };
  }

  function loadedImage(next: ImageDimensions) {
    if (dimensionsRef.current) return;
    dimensionsRef.current = next;
    setDimensions(next);
    const inputs = generationInputs.current;
    const nextCrop = centeredCrop(next, inputs.width / inputs.height);
    cropRef.current = nextCrop;
    setCrop(nextCrop);
    updateGeneration({ crop: nextCrop });
  }

  function changeLayout(next: {
    size?: string;
    multiple?: boolean;
    columns?: number;
    rows?: number;
  }) {
    const nextSize = next.size ?? size;
    const nextMultiple = next.multiple ?? multiple;
    const nextColumns = next.columns ?? columns;
    const nextRows = next.rows ?? rows;
    const nextWidth = Number(nextSize) * (nextMultiple ? nextColumns : 1);
    const nextHeight = Number(nextSize) * (nextMultiple ? nextRows : 1);
    setMultiple(nextMultiple);
    setColumns(nextColumns);
    setRows(nextRows);
    if (nextWidth === width && nextHeight === height && nextSize === size) {
      if (
        nextMultiple !== multiple ||
        nextColumns !== columns ||
        nextRows !== rows
      )
        edited();
      return;
    }
    finishCropRef.current?.();
    finishBrushStroke.current?.();
    const previous = generationInputs.current;
    const nextCrop =
      cropRef.current &&
      dimensionsRef.current &&
      nextWidth / nextHeight !== previous.width / previous.height
        ? adaptCrop(
            cropRef.current,
            dimensionsRef.current,
            nextWidth / nextHeight,
          )
        : cropRef.current;
    const cap = Math.min(maxCopies, nextWidth * nextHeight);
    const nextMask = resizePieceTypeMask(
      previous.pieceTypeMask,
      nextWidth,
      nextHeight,
    );
    setPieceTypeMask(nextMask);
    // Publish dimensions and their matching crop together before queueing work.
    updateGeneration({
      size: nextSize,
      colorId: nextSize === "48" ? 71 : color32,
      width: nextWidth,
      height: nextHeight,
      crop: nextCrop,
      pieceTypeMask: nextMask,
      capInput: String(cap),
    });
    cropRef.current = nextCrop;
    setCrop(nextCrop);
    setSize(nextSize);
    setMaxCopies(cap);
    setCapInput(String(cap));
  }

  function changeColor(next: number) {
    setColor32(next);
    updateGeneration({ colorId: next });
  }

  function changeCrop(next: ImageCropRect) {
    const previous = cropRef.current;
    if (
      previous &&
      previous.x === next.x &&
      previous.y === next.y &&
      previous.width === next.width &&
      previous.height === next.height
    )
      return;
    cropRef.current = next;
    setCrop(next);
    updateGeneration({ crop: next });
  }

  function endCrop() {
    if (!cropInteracting.current) return;
    cropInteracting.current = false;
    queueAutomatic();
  }

  useEffect(() => {
    const current = wanted;
    const request = generationRequest;
    return () => {
      current.current = null;
      request.current?.controller.abort();
    };
  }, []);

  useEffect(() => {
    if (!pending || generationRequest.current) return;
    // A fetch abort cannot stop a running server worker. Let it finish, then
    // start only the latest queued settings after their debounce has elapsed.
    const timer = window.setTimeout(
      async () => {
        if (wanted.current !== pending) return;
        const controller = new AbortController();
        generationRequest.current = { job: pending, controller };
        automaticDirty.current = false;
        setProcessing(pending);
        try {
          const mosaic = await generateMosaic(
            pending.file,
            pending.width,
            pending.height,
            { allowed: pending.allowed },
            pending.cap,
            controller.signal,
            () => wanted.current === pending,
            pending.crop,
            pending.size,
            pending.colorId,
            pending.pieceTypeMask,
            pending.fillStrategy,
          );
          if (wanted.current !== pending) return;
          const swatches =
            mosaic.color_swatches ??
            Object.fromEntries(
              mosaic.catalog_entries.map((entry) => [
                entry.color_id,
                entry.rgb,
              ]),
            );
          function refreshRgb<T extends TileCatalogEntry>(entry: T): T {
            const rgb = swatches[entry.color_id];
            return rgb && rgb !== entry.rgb ? { ...entry, rgb } : entry;
          }
          selectionRef.current = selectionRef.current.map(refreshRgb);
          setSelection(selectionRef.current);
          setExtras((current) =>
            current.map((extra) => ({
              ...extra,
              entry: refreshRgb(extra.entry),
            })),
          );
          edited();
          guideStart.current = null;
          setResult({
            mosaic,
            photo: { file: pending.file, crop: pending.crop },
          });
          setChanged(false);
        } catch (cause) {
          if (wanted.current !== pending) return;
          const message =
            cause instanceof Error
              ? cause.message
              : "Could not generate the mosaic. Try again.";
          setError(message);
          setInvalidField("generation");
        } finally {
          if (wanted.current === pending) setPending(null);
          if (generationRequest.current?.controller === controller)
            generationRequest.current = null;
          setProcessing(null);
        }
      },
      Math.max(0, pending.readyAt - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [pending, processing, setPending, edited]);

  useEffect(() => {
    const sidebar = sidebarRef.current;
    const workspace = workspaceRef.current;
    if (sidebar) sidebar.inert = explorer;
    if (workspace) workspace.inert = explorer || drawer;
    return () => {
      if (sidebar) sidebar.inert = false;
      if (workspace) workspace.inert = false;
    };
  }, [explorer, drawer]);

  const { thumbnail, replaceImage, photoError, setPhotoError } = usePhotoSource(
    initial?.file,
    (next, dimensions) => {
      finishCropRef.current?.();
      finishBrushStroke.current?.();
      const { width, height } = generationInputs.current;
      const nextCrop = centeredCrop(dimensions, width / height);
      const nextMask = emptyPieceTypeMask(width, height);
      guideStart.current = null;
      brush.current = { type: "0", size: 1 };
      dimensionsRef.current = dimensions;
      cropRef.current = nextCrop;
      setDimensions(dimensions);
      setCrop(nextCrop);
      setPieceTypeMask(nextMask);
      setFile(next);
      updateGeneration(
        { file: next, crop: nextCrop, pieceTypeMask: nextMask },
        { keepPreview: false },
      );
    },
  );

  const preview = useMemo(
    () => ({
      mosaic: result?.mosaic,
      source:
        thumbnail && file && result?.photo?.file === file
          ? { src: thumbnail, crop: result.photo.crop }
          : undefined,
      catalog: {
        revision: themes.data?.revision ?? "",
        entries: result?.mosaic.catalog_entries ?? [],
      },
    }),
    [result, themes.data?.revision, thumbnail, file],
  );
  const starterRequest = useRef(0);
  const [loadingStarter, setLoadingStarter] = useState(false);
  const [recipeNotice, setRecipeNotice] = useState("");
  const [appliedPresetRevision, setAppliedPresetRevision] = useState<number>();
  const [starterError, setStarterError] = useState<string | null>(null);
  useEffect(
    () => () => {
      starterRequest.current++;
    },
    [],
  );

  function applyStarter(pieces: Awaited<ReturnType<typeof loadStarterPieces>>) {
    setRecipeNotice(
      pieces.missing.length
        ? `Used the available pieces. Missing from this catalog: ${pieces.missing.join(", ")}.`
        : "",
    );
    basicSelection.replace(pieces.selection, pieces.preferences);
  }

  function beginStarter() {
    const request = ++starterRequest.current;
    const revision = ++selectionRevision.current;
    const inputs = generationInputs.current;
    setAppliedPresetRevision(undefined);
    setLoadingStarter(true);
    setStarterError(null);
    return {
      isCurrent: () =>
        request === starterRequest.current &&
        revision === selectionRevision.current &&
        inputs === generationInputs.current,
      finish: () => {
        if (request === starterRequest.current) setLoadingStarter(false);
      },
    };
  }

  async function startPreset(ids: readonly string[], viewMosaic = false) {
    const { isCurrent, finish } = beginStarter();
    try {
      const pieces = await loadStarterPieces(ids);
      if (isCurrent()) {
        applyStarter(pieces);
        setAppliedPresetRevision(selectionRevision.current);
        if (viewMosaic) setTab(2);
      }
    } catch (error) {
      if (isCurrent())
        setStarterError(
          error instanceof Error ? error.message : "Could not load the preset.",
        );
    } finally {
      finish();
    }
  }

  async function startExample(example: MosaicExample) {
    const { isCurrent, finish } = beginStarter();
    setPhotoError(null);
    try {
      const [photo, pieces] = await Promise.all([
        fetch(example.src).then(async (response) => {
          if (!response.ok)
            throw new Error("Could not load the example image.");
          return response.blob();
        }),
        loadStarterPieces(example.recipe.allowedPartIds, {
          allowPartial: true,
        }),
      ]);
      if (!isCurrent()) return;
      const extension =
        photo.type === "image/jpeg" ? "jpg" : photo.type.split("/")[1];
      await replaceImage(
        new File([photo], example.id + "." + extension, { type: photo.type }),
        {
          isCurrent,
          beforeCommit: () => {
            const { columns, rows, size } = example.recipe;
            changeLayout({
              size: String(size),
              multiple: columns > 1 || rows > 1,
              columns,
              rows,
            });
            if (generationInputs.current.limitCopies) {
              setLimitCopies(false);
              setCapInput(String(maxCopies));
              updateGeneration({
                limitCopies: false,
                capInput: String(maxCopies),
              });
            }
            applyStarter(pieces);
            setTab(2);
          },
        },
      );
    } catch (error) {
      if (isCurrent())
        setPhotoError(
          error instanceof Error
            ? error.message
            : "Could not load the example.",
        );
    } finally {
      finish();
    }
  }

  useEffect(() => {
    const media = window.matchMedia?.("(min-width: 60rem)");
    const resize = () => {
      if (media?.matches && drawer) {
        setDrawer(false);
        // The same controls remain mounted when the modal becomes a sidebar.
        if (
          document.activeElement === headingRef.current ||
          document.activeElement?.classList.contains("drawer-close")
        )
          collectionsRef.current?.focus();
      }
    };
    media?.addEventListener("change", resize);
    return () => media?.removeEventListener("change", resize);
  }, [drawer]);

  useEffect(() => {
    if (!drawer) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const settingsTrigger = settingsRef.current;
    headingRef.current?.focus();
    return () => {
      document.body.style.overflow = previous;
      if (restoreSettingsFocus.current) {
        restoreSettingsFocus.current = false;
        settingsTrigger?.focus();
      }
    };
  }, [drawer]);

  function closeDrawer() {
    restoreSettingsFocus.current = true;
    setDrawer(false);
  }

  function drawerKeys(event: KeyboardEvent<HTMLElement>) {
    if (
      !drawer ||
      explorer ||
      event.defaultPrevented ||
      (event.target as HTMLElement).closest(".piece-dialog")
    )
      return;
    if (event.key === "Escape") {
      event.preventDefault();
      closeDrawer();
    }
    if (event.key !== "Tab") return;
    const controls = Array.from(
      sidebarRef.current?.querySelectorAll<HTMLElement>(
        'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], summary, [tabindex="0"]',
      ) ?? [],
    ).filter((node) => node.getClientRects().length > 0);
    const first = controls[0],
      last = controls.at(-1);
    if (
      event.shiftKey &&
      (document.activeElement === first ||
        document.activeElement === headingRef.current)
    ) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }

  function chooseImage() {
    flushSync(() => {
      setTab(0);
      setDrawer(false);
    });
    fileRef.current?.focus();
    fileRef.current?.click();
  }

  function validateCap() {
    const issue = repetitionIssue({ limitCopies, width, height, capInput });
    if (issue) {
      setError(issue.message);
      setInvalidField(issue.field);
    } else if (limitCopies) setMaxCopies(Number(capInput));
  }

  function stepCap(delta: number) {
    const value = Math.max(1, Math.min(area, maxCopies + delta));
    setMaxCopies(value);
    setCapInput(String(value));
    updateGeneration({ capInput: String(value) });
  }

  function retryGeneration() {
    if (wanted.current || generationRequest.current) return;
    setError(null);
    setInvalidField(null);
    automaticDirty.current = true;
    queueAutomatic();
  }

  function fieldError(field: string) {
    return (
      <p
        id={`${field}-error`}
        role={invalidField === field && error ? "alert" : undefined}
        className="error-text"
      >
        {invalidField === field ? error : null}
      </p>
    );
  }

  const projectFiles = useProjectFiles({
    onKept: (openButton) => {
      if (drawer) openButton?.focus();
      else tabRefs.current[tab]?.focus();
    },
    snapshot,
    projectOpen,
    editRevision,
    captureSaveRevision,
    hasUnsavedChanges,
    onOpen,
  });

  const failed = invalidField === "generation" && error;
  const status =
    invalidField === "copy-limit" && error
      ? `Maximum copies per part and color. ${error}`
      : changed && file && !selectedCount
        ? `${result ? "Previous image shown. " : ""}Select at least one piece to update the mosaic.`
        : pending || processing
          ? result
            ? "Updating mosaic… Previous image shown."
            : "Generating mosaic…"
          : changed && result
            ? "Previous image shown. Change a setting to update the mosaic."
            : "";
  const generationNotice = (
    <div
      className={
        failed || status || recipeNotice ? "workspace-generation" : undefined
      }
    >
      <div role="status" className="generation-status">
        {failed ? "" : status || recipeNotice}
      </div>
      {invalidField === "copy-limit" && (
        <button
          type="button"
          className="button secondary"
          onClick={() => {
            setDrawer(false);
            setTab(2);
            requestAnimationFrame(() =>
              document.getElementById("copy-limit")?.focus(),
            );
          }}
        >
          Edit copy limit
        </button>
      )}
      {failed && (
        <>
          <p role="alert" className="error-text">
            {result && "Could not update the mosaic. Previous image shown. "}
            {error}
          </p>
          <button
            type="button"
            className="button primary"
            onClick={retryGeneration}
          >
            Retry generation
          </button>
        </>
      )}
    </div>
  );

  return (
    <div
      className={`mosaic-shell ${explorer ? "explorer-open" : ""}`}
      data-collections-docked={collectionsWidth.enabled}
      style={collectionsWidth.style}
      onKeyDown={drawerKeys}
    >
      {!drawer && !explorer && (
        <a className="workspace-skip-link" href="#workspace">
          Skip to workspace
        </a>
      )}
      <aside
        ref={sidebarRef}
        className={`settings-sidebar ${drawer ? "drawer-open" : ""}`}
        role={drawer ? "dialog" : undefined}
        aria-modal={drawer || undefined}
        aria-labelledby="settings-heading"
      >
        <header className="sidebar-header">
          <div className="desktop-brand">
            <BrandHeading />
          </div>
          <h2
            id="settings-heading"
            ref={headingRef}
            tabIndex={-1}
            className="drawer-heading"
          >
            Settings
          </h2>
          <button
            type="button"
            className="button secondary drawer-close"
            onClick={closeDrawer}
            aria-label="Close Settings"
          >
            Close
          </button>
        </header>
        <div className="settings-form">
          <div className="sidebar-body">
            <fieldset className="settings-fields">
              {projectFiles.files}
              <section className="setting-section">
                <BaseplateSettings
                  size={size}
                  colorId={colorId}
                  swatches={swatches}
                  changeLayout={changeLayout}
                  changeColor={changeColor}
                />
                {fieldError("baseplate")}
              </section>
              <section className="setting-section">
                <button
                  type="button"
                  ref={collectionsRef}
                  className={`button secondary collections-trigger ${explorer ? "active" : ""}`}
                  onClick={() => {
                    setExplorer(true);
                  }}
                >
                  Collections
                </button>
                <p className="selection-summary" aria-live="polite">
                  {selectedCount}{" "}
                  {selectedCount === 1
                    ? "part and color selected"
                    : "parts and colors selected"}
                </p>
                {fieldError("selection")}
              </section>
              <AdvancedSettings
                recoveryPreference={projectFiles.preference}
                multiple={multiple}
                rows={rows}
                columns={columns}
                width={width}
                height={height}
                changeLayout={changeLayout}
              />
            </fieldset>
          </div>
          {drawer && (
            <footer className="sidebar-footer">
              {projectFiles.notice}
              {generationNotice}
            </footer>
          )}
        </div>
      </aside>
      <EditorWorkspace
        tab={tab}
        setTab={setTab}
        openSettings={() => setDrawer(true)}
        workspaceRef={workspaceRef}
        settingsRef={settingsRef}
        tabRefs={tabRefs}
        notice={
          !drawer && (
            <>
              {projectFiles.notice}
              {generationNotice}
            </>
          )
        }
      >
        <section
          role="tabpanel"
          id="output-panel-0"
          aria-labelledby="output-tab-0"
          hidden={tab !== 0}
          className="output-panel source-image-panel"
          tabIndex={0}
        >
          <ImageWorkspace
            hasImage={!!thumbnail}
            fileRef={fileRef}
            photoError={photoError}
            busy={loadingStarter}
            onUpload={(file) => {
              if (file) {
                starterRequest.current++;
                setLoadingStarter(false);
                setRecipeNotice("");
                void replaceImage(file);
              }
            }}
            onExample={(example) => void startExample(example)}
          >
            {file && !selectedCount && (
              <div className="image-next-step">
                <p>Choose the pieces for your mosaic.</p>
                <div className="starter-actions">
                  <button
                    type="button"
                    className="button primary"
                    disabled={loadingStarter}
                    onClick={() => void startPreset(["3070b"], true)}
                  >
                    Use 1×1 tiles
                  </button>
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => setExplorer(true)}
                  >
                    Choose other pieces
                  </button>
                </div>
                {starterError && (
                  <p role="alert" className="error-text">
                    {starterError}
                  </p>
                )}
              </div>
            )}
            {thumbnail && (
              <ImageCrop
                key={thumbnail}
                src={thumbnail}
                dimensions={dimensions}
                crop={crop}
                onLoad={loadedImage}
                onError={() => {
                  setPhotoError("Choose a valid JPEG, PNG or WebP image.");
                }}
                finishCropRef={finishCropRef}
                onCropDirty={() => {
                  edited();
                  clearResult(true);
                  automaticDirty.current = true;
                }}
                onChange={changeCrop}
                onInteractionStart={() => {
                  cropInteracting.current = true;
                  if (automaticDirty.current) setPending(null);
                }}
                onInteractionEnd={endCrop}
              />
            )}
          </ImageWorkspace>
        </section>
        <section
          role="tabpanel"
          id="output-panel-1"
          aria-labelledby="output-tab-1"
          hidden={tab !== 1}
          className="output-panel piece-brush-panel"
          tabIndex={0}
        >
          {thumbnail && crop ? (
            <PieceTypeBrush
              key={`${thumbnail}-${width}-${height}`}
              src={thumbnail}
              crop={crop}
              mask={pieceTypeMask}
              initialBrush={brush.current}
              onBrushChange={(next) => {
                if (
                  brush.current.type !== next.type ||
                  brush.current.size !== next.size
                )
                  edited();
                brush.current = next;
              }}
              finishStrokeRef={finishBrushStroke}
              onChange={(next) => {
                setPieceTypeMask(next);
                updateGeneration({ pieceTypeMask: next });
              }}
              onInteractionStart={() => {
                brushInteracting.current = true;
                if (automaticDirty.current) setPending(null);
              }}
              onStrokeDirty={() => {
                edited();
                clearResult(true);
              }}
              onInteractionEnd={() => {
                if (!brushInteracting.current) return;
                brushInteracting.current = false;
                queueAutomatic();
              }}
            />
          ) : (
            <div className="piece-brush-editor">
              <EditorToolbar label="Brush controls">
                <button className="button secondary" onClick={chooseImage}>
                  Choose image
                </button>
              </EditorToolbar>
              <div className="empty-state">
                <p>Choose an image in the Image tab to paint piece types.</p>
              </div>
            </div>
          )}
        </section>
        <section
          role="tabpanel"
          id="output-panel-2"
          aria-labelledby="output-tab-2"
          hidden={tab !== 2}
          className="output-panel image-panel"
          tabIndex={0}
        >
          <div className="mosaic-with-extras">
            <MosaicView
              {...preview}
              controls={
                <>
                  {" "}
                  {!result && file && !selectedCount && (
                    <button
                      className="button primary"
                      onClick={() => void startPreset(["3070b"])}
                      disabled={loadingStarter}
                    >
                      Use 1×1 tiles
                    </button>
                  )}
                  {!result && !file && (
                    <button
                      type="button"
                      className="button secondary"
                      onClick={chooseImage}
                    >
                      Choose image
                    </button>
                  )}
                  <label className="mosaic-fill-strategy">
                    Fill strategy
                    <select
                      className="field"
                      value={fillStrategy}
                      onChange={(event) => {
                        const next = event.target.value as FillStrategy;
                        setFillStrategy(next);
                        updateGeneration({ fillStrategy: next });
                      }}
                    >
                      <option value="balanced">Balanced</option>
                      <option value="fewer_pieces">Fewer pieces</option>
                      <option value="fewer_1x1_tiles">Fewer 1×1 pieces</option>
                    </select>
                  </label>
                  <RepetitionLimit
                    area={area}
                    limitCopies={limitCopies}
                    maxCopies={maxCopies}
                    capInput={capInput}
                    validateCap={validateCap}
                    stepCap={stepCap}
                    invalid={invalidField === "copy-limit"}
                    error={fieldError("copy-limit")}
                    onEnableLimit={(enabled) => {
                      setLimitCopies(enabled);
                      setCapInput(String(maxCopies));
                      updateGeneration({
                        limitCopies: enabled,
                        capInput: String(maxCopies),
                      });
                    }}
                    onCapInput={(value) => {
                      setCapInput(value);
                      updateGeneration(
                        { capInput: value },
                        { showIssue: false },
                      );
                      const n = Number(value);
                      if (Number.isInteger(n) && n >= 1 && n <= area)
                        setMaxCopies(n);
                    }}
                  />
                  {result ? (
                    <BuildGuideDownload
                      extras={extras}
                      key={result.mosaic.id}
                      mosaic={result.mosaic}
                      photo={result.photo}
                      disabled={changed}
                      initialTitle={guideTitle.current}
                      onTitleChange={(title) => {
                        if (guideTitle.current !== title) edited();
                        guideTitle.current = title;
                      }}
                      initialStart={guideStart.current}
                      onStartChange={(next) => {
                        if (
                          next.x !== (guideStart.current?.x ?? 0) ||
                          next.y !== (guideStart.current?.y ?? 0)
                        )
                          edited();
                        guideStart.current = next;
                      }}
                    />
                  ) : (
                    <button type="button" className="button secondary" disabled>
                      Build guide PDF
                    </button>
                  )}
                </>
              }
            >
              <div className="mosaic-workarea">
                {!pending && !processing && !failed && (
                  <div className="empty-state">
                    {" "}
                    <p>
                      {!file
                        ? "Choose an image in the Image tab."
                        : error
                          ? error
                          : !selectedCount
                            ? "Select at least one piece to generate a mosaic."
                            : crop
                              ? "Change a setting to generate this mosaic."
                              : "Waiting for the image to load…"}
                    </p>
                    {starterError && (
                      <p role="alert" className="error-text">
                        {starterError}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </MosaicView>
            <ExtraPiecesPanel
              extras={extras}
              onChange={(next) => {
                edited();
                setExtras(next);
              }}
              availableEntries={availableEntries}
            />
          </div>
        </section>
        <section
          role="tabpanel"
          id="output-panel-3"
          aria-labelledby="output-tab-3"
          hidden={tab !== 3}
          className="output-panel"
          tabIndex={0}
        >
          <MosaicPartsList
            placements={result?.mosaic.placements ?? []}
            extras={extras}
            catalogByKey={catalogByKey}
            active={tab === 3}
            actions={
              result && !changed && result.mosaic === initial?.mosaic ? (
                <RestoredBrickLinkExport
                  extras={extras}
                  mosaic={result.mosaic}
                />
              ) : (
                <BrickLinkExport
                  extras={extras}
                  mosaicId={!changed ? (result?.mosaic.id ?? null) : null}
                />
              )
            }
            emptyState={
              !result || changed ? (
                <div className="empty-state">
                  <p>
                    {changed && result
                      ? "Update the mosaic to see the current buying list."
                      : "Your buying list will appear when the mosaic is ready."}
                  </p>
                  <button
                    className="button secondary"
                    onClick={file ? () => setTab(2) : chooseImage}
                  >
                    {file ? "View mosaic" : "Choose image"}
                  </button>
                </div>
              ) : undefined
            }
          />
        </section>
      </EditorWorkspace>
      {explorer && (
        <CollectionsExplorer
          starterPresets={
            <StarterPresets
              busy={loadingStarter}
              error={starterError}
              appliedCount={
                appliedPresetRevision === selectionRevision.current
                  ? selectedCount
                  : undefined
              }
              onSelect={startPreset}
            />
          }
          originNames={initial?.originNames}
          sizing={collectionsWidth}
          basic={basicSelection}
          selection={selection}
          selectionRevision={selectionRevision}
          browsedTheme={browsedTheme}
          onBrowseTheme={(theme) => {
            if (theme !== browsedTheme) edited();
            setBrowsedTheme(theme);
          }}
          restoreFocus={() => {
            const desktop =
              window.matchMedia?.("(min-width: 60rem)").matches ?? true;
            if (desktop || drawer) collectionsRef.current?.focus();
            else settingsRef.current?.focus();
          }}
          onClose={() => setExplorer(false)}
        />
      )}
    </div>
  );
}
