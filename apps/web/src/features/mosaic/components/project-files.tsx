import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useRef, useState } from "react";
import { useProjectRecovery, type ProjectOpen } from "./use-project-recovery";
import { decodePhoto } from "./use-photo-source";
import {
  decodeMosaicProject,
  decodeRecoveryCopy,
  type RecoveryCopy,
  encodeMosaicProject,
  type MosaicProject,
} from "../lib/mosaic-project";

async function checkSource(project: MosaicProject) {
  if (!project.file) return;
  const url = URL.createObjectURL(project.file);
  try {
    const dimensions = await decodePhoto(url);
    if (
      project.dimensions &&
      (dimensions.width !== project.dimensions.width ||
        dimensions.height !== project.dimensions.height)
    )
      throw new Error();
  } catch {
    throw new Error(
      "The saved photo is damaged or its dimensions are invalid.",
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function useProjectFiles({
  snapshot,
  editRevision,
  projectOpen,
  onOpen,
  onKept,
  captureSaveRevision,
  hasUnsavedChanges,
}: {
  snapshot: (finish?: boolean) => MosaicProject;
  editRevision: number;
  projectOpen?: ProjectOpen;
  onKept: (openButton: HTMLButtonElement | null) => void;
  captureSaveRevision: () => () => void;
  hasUnsavedChanges: () => boolean;
  onOpen: (project: MosaicProject, projectOpen?: ProjectOpen) => void;
}) {
  const recovery = useProjectRecovery(
    editRevision,
    () => snapshot(false),
    projectOpen,
  );
  const selectedOpen = useRef<ProjectOpen | undefined>(undefined);
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<"open" | "save" | null>(null);
  const [replacement, setReplacement] = useState<MosaicProject | null>(null);
  const openButton = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const busy = !!pending || !!replacement;
  const [error, setError] = useState("");
  const [restoring, setRestoring] = useState(false);
  const returnAfterKeep = useRef(false);
  useEffect(() => {
    if (!returnAfterKeep.current || recovery.busy) return;
    if (recovery.error || recovery.conflict) {
      returnAfterKeep.current = false;
    } else if (!recovery.offered) {
      returnAfterKeep.current = false;
      if (document.activeElement === document.body) onKept(openButton.current);
    }
  }, [
    recovery.busy,
    recovery.error,
    recovery.conflict,
    recovery.offered,
    onKept,
  ]);
  async function open(source: File | RecoveryCopy, version?: string) {
    const opened: ProjectOpen = {
      source: source instanceof File ? "file" : "recovery",
      version,
    };
    selectedOpen.current = opened;
    setRestoring(opened.source === "recovery");
    setPending("open");
    setError("");
    try {
      const project =
        source instanceof File
          ? await decodeMosaicProject(source)
          : await decodeRecoveryCopy(source);
      await checkSource(project);
      if (hasUnsavedChanges()) setReplacement(project);
      else onOpen(project, opened);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not open this project.",
      );
    } finally {
      setPending(null);
    }
  }
  async function save() {
    setRestoring(false);
    setPending("save");
    setError("");
    try {
      const project = snapshot();
      const saved = captureSaveRevision();
      const blob = await encodeMosaicProject(project);
      const url = URL.createObjectURL(blob);
      try {
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download =
          (project.file?.name.replace(/\.[^.]*$/, "") || "mosaic") + ".legoart";
        anchor.click();
        saved();
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 30_000);
      }
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not save this project.",
      );
    } finally {
      setPending(null);
    }
  }
  const files = (
    <section className="setting-section" aria-label="Project files">
      <div className="grid grid-cols-2 gap-2">
        <button
          className="button secondary"
          type="button"
          ref={openButton}
          onClick={() => {
            if (!busy) {
              returnFocus.current = openButton.current;
              input.current?.click();
            }
          }}
          disabled={pending === "save"}
          aria-disabled={busy || undefined}
        >
          Open
        </button>
        <button
          className="button secondary"
          type="button"
          onClick={() => void save()}
          disabled={busy}
        >
          Save
        </button>
        <input
          ref={input}
          type="file"
          accept=".legoart,application/json"
          hidden
          disabled={busy}
          aria-label="Project file"
          onChange={(event) => {
            const selected = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (selected && !busy)
              void open(
                selected,
                recovery.offered ? undefined : recovery.record?.version,
              );
          }}
        />
      </div>
      <Dialog.Root
        open={!!replacement}
        onOpenChange={(open) => {
          if (!open) setReplacement(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/40" />
          <Dialog.Content
            role="alertdialog"
            className="piece-dialog flex flex-col gap-3"
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              const trigger = returnFocus.current ?? openButton.current;
              if (trigger?.isConnected) trigger.focus();
            }}
          >
            <Dialog.Title>Discard unsaved changes?</Dialog.Title>
            <Dialog.Description>
              Opening the selected project will discard your current edits.
            </Dialog.Description>
            <div className="flex flex-wrap gap-2">
              <Dialog.Close className="button secondary">Cancel</Dialog.Close>
              <button
                type="button"
                className="button primary"
                onClick={() => {
                  if (replacement) onOpen(replacement, selectedOpen.current);
                }}
              >
                Discard and open
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      {pending && !restoring && (
        <p role="status">
          {pending === "open" ? "Opening project…" : "Saving project…"}
        </p>
      )}
      {error && !restoring && (
        <p role="alert" className="error-text">
          {error}
        </p>
      )}
    </section>
  );
  const preference = recovery.record && (
    <button
      type="button"
      className="button secondary"
      disabled={busy || recovery.busy}
      onClick={recovery.toggle}
    >
      {recovery.record.enabled
        ? "Turn off recovery and delete copy"
        : "Turn on local recovery"}
    </button>
  );
  const previous = recovery.offered ? recovery.record : null;
  const notice = (previous?.copy || recovery.conflict || recovery.error) && (
    <section className="recovery-notice" aria-label="Local project recovery">
      {recovery.conflict && (
        <p role="status">
          {recovery.record?.enabled === false
            ? "Local recovery was turned off in another tab."
            : "The recovery copy changed in another tab."}
        </p>
      )}
      {previous?.copy && (
        <>
          <p>
            A previous project is saved in this browser. Keeping the current
            project replaces that copy.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="button primary"
              disabled={busy || recovery.busy}
              onClick={(event) => {
                returnFocus.current = event.currentTarget;
                if (previous.copy) void open(previous.copy, previous.version);
              }}
            >
              Restore previous project
            </button>
            <button
              type="button"
              className="button secondary"
              disabled={busy || recovery.busy}
              onClick={() => {
                returnAfterKeep.current = true;
                recovery.keep();
              }}
            >
              Keep current project
            </button>
          </div>
          {restoring && pending && <p role="status">Opening project…</p>}
          {restoring && error && (
            <p role="alert" className="error-text">
              {error}
            </p>
          )}
        </>
      )}
      {recovery.error && (
        <div>
          <p aria-live="polite">{recovery.error}</p>
          <button
            type="button"
            className="button secondary"
            onClick={recovery.retry}
          >
            Retry local recovery
          </button>
        </div>
      )}
    </section>
  );
  return { files, notice, preference };
}
