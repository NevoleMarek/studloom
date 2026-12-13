import * as Dialog from "@radix-ui/react-dialog";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ExtraPiece, MosaicResponse } from "../lib/mosaic-types";
import {
  restoreMosaic,
  fetchBrickLinkExport,
  fetchBrickLinkFile,
} from "../lib/mosaic-api";
import type { BrickLinkExport as ExportReport } from "../lib/mosaic-types";

function CopyLabel({ copied }: { copied: boolean }) {
  return (
    <>
      <svg
        aria-hidden="true"
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {copied ? (
          <path className="copy-check" pathLength="1" d="m4 12 5 5L20 6" />
        ) : (
          <>
            <rect x="8" y="8" width="12" height="13" rx="2" />
            <path d="M15 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" />
          </>
        )}
      </svg>
      Copy XML
    </>
  );
}

type Props = {
  extras?: ExtraPiece[];
  mosaicId: string | null;
  footerTarget?: HTMLElement | null;
};
export function RestoredBrickLinkExport({
  mosaic,
  extras,
  footerTarget,
}: {
  mosaic: MosaicResponse;
  extras?: ExtraPiece[];
  footerTarget?: HTMLElement | null;
}) {
  const [id, setId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    restoreMosaic(mosaic, controller.signal)
      .then((restored) => {
        if (!controller.signal.aborted) setId(restored.id);
      })
      .catch((cause) => {
        if (!controller.signal.aborted)
          setError(
            cause instanceof Error
              ? cause.message
              : "Could not prepare this saved build for BrickLink export.",
          );
      });
    return () => controller.abort();
  }, [mosaic, attempt]);
  return (
    <>
      <BrickLinkExport
        mosaicId={id}
        extras={extras}
        footerTarget={footerTarget}
      />
      {error && (
        <p role="alert" className="error-text">
          {error}{" "}
          <button
            type="button"
            className="button secondary"
            onClick={() => {
              setError(null);
              setAttempt((value) => value + 1);
            }}
          >
            Retry export
          </button>
        </p>
      )}
    </>
  );
}
export function BrickLinkExport(props: Props) {
  const key = JSON.stringify([
    props.mosaicId,
    props.extras?.map(({ entry, quantity }) => [
      entry.part_id,
      entry.color_id,
      quantity,
    ]),
  ]);
  return <ExportSession key={key} {...props} />;
}
function ExportSession({ mosaicId, extras, footerTarget }: Props) {
  const [report, setReport] = useState<ExportReport | null>(null);
  const [xml, setXml] = useState<string | null>(null);
  const [allowPartial, setAllowPartial] = useState(false);
  const [pending, setPending] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  const [manual, setManual] = useState(false);
  const [open, setOpen] = useState(false);
  const revision = useRef(0);
  const readyRevision = useRef(-1);
  const consentRef = useRef(false);
  const returnFocus = useRef<HTMLElement | null>(null);
  const failure = useCallback((cause: unknown) => {
    revision.current++;
    readyRevision.current = -1;
    setXml(null);
    setCopied(false);
    setPending(false);
    const message =
      cause instanceof Error ? cause.message : "Export failed. Try again.";
    const gone = /not found|no longer.*cache|HTTP 404/i.test(message);
    setExpired(gone);
    setError(
      gone
        ? "This export has expired. Save the project and reopen the .legoart file to export this build."
        : message,
    );
  }, []);
  const prepare = useCallback(
    async (partial: boolean, existing?: ExportReport) => {
      if (!mosaicId) return;
      const current = ++revision.current;
      readyRevision.current = -1;
      setXml(null);
      setCopied(false);
      setError(null);
      setPending(true);
      try {
        const next = existing ?? (await fetchBrickLinkExport(mosaicId, extras));
        if (revision.current !== current) return;
        setReport(next);
        if (next.items.length && (!next.omissions.length || partial)) {
          const file = await fetchBrickLinkFile(
            mosaicId,
            "xml",
            partial,
            extras,
          );
          const text = await file.text();
          if (revision.current !== current) return;
          readyRevision.current = current;
          setXml(text);
        }
      } catch (cause) {
        if (revision.current === current) failure(cause);
      } finally {
        if (revision.current === current) setPending(false);
      }
    },
    [mosaicId, extras, failure],
  );
  useEffect(() => {
    void prepare(false);
    const requests = revision;
    return () => {
      requests.current++;
      readyRevision.current = -1;
    };
  }, [prepare]);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 5000);
    return () => clearTimeout(timer);
  }, [copied]);
  function close() {
    ++revision.current;
    // Closing invalidates pending downloads and revokes partial consent.
    if (report?.omissions.length || pending) {
      readyRevision.current = -1;
      setXml(null);
    } else if (xml) readyRevision.current = revision.current;
    consentRef.current = false;
    setAllowPartial(false);
    setPending(false);
    setManual(false);
    setOpen(false);
  }
  function changeConsent(checked: boolean) {
    consentRef.current = checked;
    setAllowPartial(checked);
    ++revision.current;
    readyRevision.current = -1;
    setXml(null);
    setCopied(false);
    setError(null);
    setPending(false);
    if (checked && report) void prepare(true, report);
  }
  const ready =
    !!xml &&
    readyRevision.current === revision.current &&
    !expired &&
    (!report?.omissions.length || allowPartial);
  function copyXml() {
    if (!ready || !xml || (report?.omissions.length && !consentRef.current))
      return;
    const current = revision.current;
    setCopied(false);
    setError(null);
    const reject = () => {
      if (revision.current !== current) return;
      setPending(false);
      setManual(true);
      setOpen(true);
      setError("Couldn’t copy XML. Copy it manually below.");
    };
    if (!window.isSecureContext || !navigator.clipboard?.writeText) {
      reject();
      return;
    }
    setPending(true);
    // Start the clipboard write in the user gesture, with no awaited fetch.
    try {
      navigator.clipboard.writeText(xml).then(() => {
        if (revision.current === current && readyRevision.current === current) {
          setPending(false);
          setCopied(true);
        }
      }, reject);
    } catch {
      reject();
    }
  }
  async function downloadOmissions() {
    if (!mosaicId || expired) return;
    const current = revision.current;
    const partial = consentRef.current;
    setPending(true);
    setError(null);
    setCopied(false);
    try {
      const file = await fetchBrickLinkFile(
        mosaicId,
        "omissions",
        partial,
        extras,
      );
      if (revision.current !== current) return;
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = "mosaic-bricklink-omissions.csv";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (cause) {
      if (revision.current === current) {
        failure(cause);
        setOpen(true);
      }
    } finally {
      if (revision.current === current) setPending(false);
    }
  }
  function startCopy() {
    if (ready) copyXml();
    else {
      setOpen(true);
      if (!error && !report?.omissions.length && report?.items.length)
        void prepare(false, report);
    }
  }
  const footer = (
    <div className="export-footer">
      {copied && !open && (
        <p role="status" className="sr-only">
          XML copied to clipboard
        </p>
      )}
      <div className="export-actions">
        <button
          type="button"
          className="button secondary"
          disabled={!mosaicId || pending}
          onClick={startCopy}
        >
          <CopyLabel copied={copied} />
        </button>
      </div>
      <a
        className="button secondary bricklink-link"
        aria-label="Open BrickLink (new tab)"
        href="https://www.bricklink.com/v2/wanted/upload.page"
        target="_blank"
        rel="noopener noreferrer"
      >
        Open BrickLink{" "}
        <svg
          aria-hidden="true"
          width="14"
          height="14"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
        >
          <path d="M3 13 13 3M4 3h9v9" />
        </svg>
      </a>
    </div>
  );
  return (
    <>
      {footerTarget ? createPortal(footer, footerTarget) : footer}
      <Dialog.Root
        open={open}
        onOpenChange={(open) => {
          if (!open) close();
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/40" />
          <Dialog.Content
            className="piece-dialog export-dialog"
            onOpenAutoFocus={() => {
              returnFocus.current =
                document.activeElement instanceof HTMLElement
                  ? document.activeElement
                  : null;
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              if (returnFocus.current?.isConnected) returnFocus.current.focus();
            }}
          >
            <Dialog.Title>BrickLink XML</Dialog.Title>
            <Dialog.Description className="sr-only">
              Review and confirm this export.
            </Dialog.Description>
            {error && (
              <p role="alert" className="error-text">
                {error}
              </p>
            )}
            {pending && <p role="status">Preparing XML…</p>}
            {copied && (
              <p role="status" className="sr-only">
                XML copied to clipboard
              </p>
            )}
            {report && !!report.omissions.length && (
              <>
                <p className="warning-text">
                  {report.total_pieces - report.mapped_pieces}{" "}
                  {report.total_pieces - report.mapped_pieces === 1
                    ? "piece has"
                    : "pieces have"}{" "}
                  missing or ambiguous mappings.
                </p>
                {!!report.items.length ? (
                  <label className="check-row">
                    <input
                      type="checkbox"
                      checked={allowPartial}
                      disabled={expired}
                      onChange={(event) => changeConsent(event.target.checked)}
                    />
                    I accept an incomplete list containing only the{" "}
                    {report.mapped_pieces} mapped pieces.
                  </label>
                ) : (
                  <p>No mapped pieces can be exported.</p>
                )}
              </>
            )}
            {error && !manual && !expired && (
              <button
                type="button"
                className="button secondary"
                disabled={pending}
                onClick={() => void prepare(allowPartial)}
              >
                Retry
              </button>
            )}
            {(!!report?.items.length || manual) && (
              <div className="export-actions">
                <button
                  type="button"
                  className="button secondary"
                  disabled={!ready || pending}
                  onClick={copyXml}
                >
                  <CopyLabel copied={copied} />
                </button>
              </div>
            )}
            {report && (
              <details>
                <summary>Export details</summary>
                <div className="section-content">
                  <p>
                    Mapped {report.mapped_pieces} of {report.total_pieces}{" "}
                    pieces. Mapping version: {report.mapping_version}.
                  </p>
                  {!!report.omissions.length && (
                    <>
                      <ul className="omissions-list">
                        {report.omissions.map((row) => (
                          <li key={`${row.part_id}:${row.color_id}`}>
                            {row.quantity} × {row.part_id}, catalog color{" "}
                            {row.color_id}: {row.reasons.join("; ")}
                          </li>
                        ))}
                      </ul>
                      <button
                        type="button"
                        className="button secondary"
                        disabled={pending || expired}
                        onClick={() => void downloadOmissions()}
                      >
                        Download omissions CSV
                      </button>
                    </>
                  )}
                  <details>
                    <summary>Mapping sources</summary>
                    <ul>
                      {report.sources.map((source) => (
                        <li key={`${source.name}:${source.url}`}>
                          <a
                            href={source.url}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {source.name}
                          </a>{" "}
                          · {source.license}
                        </li>
                      ))}
                    </ul>
                  </details>
                </div>
              </details>
            )}
            {manual && xml && (
              <details>
                <summary>Copy manually</summary>
                <label className="field-label">
                  XML
                  <textarea
                    readOnly
                    rows={6}
                    value={xml}
                    className="field xml-field"
                    onFocus={(event) => event.currentTarget.select()}
                  />
                </label>
              </details>
            )}
            <Dialog.Close asChild>
              <button type="button" className="button secondary">
                Cancel
              </button>
            </Dialog.Close>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
