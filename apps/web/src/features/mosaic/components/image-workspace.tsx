import { EditorToolbar } from "./editor-toolbar";
import type { ReactNode, RefObject } from "react";
import { useState } from "react";
import { mosaicExamples, type MosaicExample } from "../lib/examples";

export function ImageWorkspace({
  hasImage,
  fileRef,
  photoError,
  busy,
  onUpload,
  onExample,
  children,
}: {
  hasImage: boolean;
  fileRef: RefObject<HTMLInputElement | null>;
  photoError: string | null;
  busy: boolean;
  onUpload: (file?: File) => void;
  onExample: (example: MosaicExample) => void;
  children: ReactNode;
}) {
  const [dragging, setDragging] = useState(false);
  return (
    <div
      className="image-editor-content"
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        onUpload(event.dataTransfer.files[0]);
      }}
      data-dragging={dragging}
    >
      <EditorToolbar label="Image controls">
        <label
          id="image-upload-label"
          htmlFor="photo"
          className={`button ${hasImage ? "secondary" : "primary"} upload-control`}
        >
          {hasImage ? "Replace image" : "Choose image"}
        </label>
        <input
          id="photo"
          aria-labelledby="image-upload-label"
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          aria-invalid={!!photoError}
          aria-describedby={photoError ? "photo-error" : undefined}
          className="image-input"
          onChange={(event) => {
            const next = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            onUpload(next);
          }}
        />
        {!hasImage && mosaicExamples[0] && (
          <button
            type="button"
            className="button secondary"
            disabled={busy}
            onClick={() => onExample(mosaicExamples[0]!)}
          >
            Try example
          </button>
        )}
      </EditorToolbar>
      {!hasImage && (
        <section className="image-intro" aria-labelledby="image-intro-title">
          <div>
            <h2 id="image-intro-title">
              <label htmlFor="photo">Start with a photo</label>
            </h2>
            <p>Drop a JPEG, PNG or WebP here to build your mosaic.</p>
          </div>
        </section>
      )}
      {busy && <p role="status">Loading starter pieces…</p>}
      {photoError && (
        <p id="photo-error" role="alert" className="error-text">
          {photoError}
        </p>
      )}
      {hasImage ? (
        children
      ) : (
        <section aria-label="Example gallery" className="example-gallery">
          <h2>Example gallery</h2>
          <div className="example-grid">
            {mosaicExamples.map((example) => (
              <button
                key={example.id}
                type="button"
                className="example-card"
                disabled={busy}
                onClick={() => onExample(example)}
              >
                <img src={example.src} alt="" />
                <span>{example.title}</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
