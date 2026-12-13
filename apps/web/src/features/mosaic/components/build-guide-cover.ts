import bidiFactory from "bidi-js";
import fontkit from "@pdf-lib/fontkit";
import { rgb, type PDFDocument, type PDFPage } from "pdf-lib";
import { requiredBytes } from "./build-guide-artwork";

const mm = (value: number) => (value * 72) / 25.4;
const maxWidth = mm(250);
const maxTitleHeight = mm(30);
const minSize = 21;
const bidi = bidiFactory();
const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

async function loadFace(pdf: PDFDocument, name: string, signal?: AbortSignal) {
  const bytes = new Uint8Array(
    await requiredBytes(`/fonts/${name}.ttf`, "guide font", signal),
  );
  // Embed the full font. Subsetting can lose strokes from composite glyphs.
  return { metrics: fontkit.create(bytes), font: await pdf.embedFont(bytes) };
}
type Face = Awaited<ReturnType<typeof loadFace>>;
const supports = (face: Face, text: string) =>
  Array.from(text).every((ch) =>
    face.metrics.hasGlyphForCodePoint(ch.codePointAt(0)!),
  );

function fontRuns(text: string, faces: Face[]) {
  const runs: { face: Face; text: string; x: number }[] = [];
  for (const { segment } of graphemes.segment(text)) {
    const face = faces.find((f) => supports(f, segment)) ?? faces[0];
    const prior = runs.at(-1);
    if (prior?.face === face) prior.text += segment;
    else runs.push({ face, text: segment, x: 0 });
  }
  return runs;
}

function visualRuns(
  text: string,
  faces: Face[],
  embedding: ReturnType<typeof bidi.getEmbeddingLevels>,
) {
  if (!embedding.levels.some((level) => level % 2))
    return fontRuns(text, faces);

  // Resolve spaces, punctuation and numbers before selecting a font. Fontkit
  // shapes one script at a time and pdf-lib paints runs from left to right.
  const spans = new Map<number, { level: number; text: string }>();
  let prior;
  for (const { segment, index } of graphemes.segment(text)) {
    const level = embedding.levels[index];
    if (!prior || prior.level !== level) {
      prior = { level, text: "" };
      spans.set(index, prior);
    }
    prior.text += (level % 2 && bidi.getMirroredCharacter(segment)) || segment;
  }
  const runs: ReturnType<typeof fontRuns> = [];
  for (const index of bidi.getReorderedIndices(text, embedding)) {
    const span = spans.get(index);
    if (!span) continue;
    if (span.level % 2 === 0) {
      runs.push(...fontRuns(span.text, faces));
      continue;
    }
    const covering = faces.find((face) => supports(face, span.text));
    const pieces = fontRuns(span.text, covering ? [covering] : faces);
    for (const run of pieces.reverse()) {
      // A neutral-only run has no RTL script for fontkit to infer.
      if (run.face.metrics.layout(run.text).direction !== "rtl")
        run.text = Array.from(graphemes.segment(run.text), (g) => g.segment)
          .reverse()
          .join("");
      runs.push(run);
    }
  }
  return runs;
}

function measure(
  text: string,
  faces: Face[],
  embedding: ReturnType<typeof bidi.getEmbeddingLevels>,
) {
  const runs = visualRuns(text, faces, embedding);
  let advance = 0,
    left = Infinity,
    right = -Infinity,
    top = -Infinity,
    bottom = Infinity;
  for (const run of runs) {
    run.x = advance;
    const { metrics } = run.face;
    // pdf-lib prints each encoded glyph at its nominal advance, without kerning.
    for (const glyph of metrics.layout(run.text).glyphs) {
      const box = glyph.bbox,
        em = metrics.unitsPerEm;
      if (box.maxX > box.minX && box.maxY > box.minY) {
        left = Math.min(left, advance + box.minX / em);
        right = Math.max(right, advance + box.maxX / em);
        top = Math.max(top, box.maxY / em);
        bottom = Math.min(bottom, box.minY / em);
      }
      advance += glyph.advanceWidth / em;
    }
  }
  if (!Number.isFinite(left))
    return { text, runs, left: 0, right: advance, top: 0, bottom: 0 };
  return { text, runs, left, right, top, bottom };
}

function paragraphLayout(text: string, faces: Face[]) {
  const embedding = bidi.getEmbeddingLevels(text);
  const direction = embedding.paragraphs[0]?.level % 2 ? "rtl" : "ltr";
  const cache = new Map<string, ReturnType<typeof measure>>();
  function lineAt(start: number, end: number, ellipsis = false) {
    const key = `${start}:${end}:${ellipsis}`;
    let line = cache.get(key);
    if (!line) {
      const value = text.slice(start, end) + (ellipsis ? "…" : "");
      // An ellipsis replaces the rest of the paragraph. Re-resolve its
      // neutral direction in the context of the surviving prefix.
      const levels = ellipsis
        ? bidi.getEmbeddingLevels(text.slice(0, end) + "…", direction).levels
        : embedding.levels;
      line = measure(value, faces, {
        levels: levels.subarray(start, start + value.length),
        paragraphs: [
          {
            start: 0,
            end: value.length - 1,
            level: direction === "rtl" ? 1 : 0,
          },
        ],
      });
      cache.set(key, line);
    }
    return { ...line, start, lineAt };
  }
  return { text, lineAt };
}

type Paragraph = ReturnType<typeof paragraphLayout>;
type Line = ReturnType<Paragraph["lineAt"]>;

function* wrap(paragraphs: Paragraph[], fits: (line: Line) => boolean) {
  for (const { text, lineAt } of paragraphs) {
    let start = 0,
      end = 0;
    for (const word of text.matchAll(/\S+/gu)) {
      const wordEnd = word.index + word[0].length;
      if (fits(lineAt(start, wordEnd))) {
        end = wordEnd;
        continue;
      }
      if (start < end) yield lineAt(start, end);
      start = end = word.index;
      for (const { segment } of graphemes.segment(word[0])) {
        if (start < end && !fits(lineAt(start, end + segment.length))) {
          yield lineAt(start, end);
          start = end;
        }
        end += segment.length;
      }
    }
    yield lineAt(start, end);
  }
}

export async function prepareCoverTitle(
  pdf: PDFDocument,
  input?: string,
  signal?: AbortSignal,
) {
  const title = input?.trim();
  pdf.setTitle(title || "Mosaic build guide");
  if (!title) return;
  const text = title.toUpperCase().normalize("NFC");
  const faces = [await loadFace(pdf, "ArchivoBlack-Regular", signal)];
  for (const name of ["LiberationSerif-Regular", "Allura-Regular"]) {
    if (
      Array.from(graphemes.segment(text)).every(
        ({ segment }) =>
          /^\s+$/u.test(segment) || faces.some((f) => supports(f, segment)),
      )
    )
      break;
    faces.push(await loadFace(pdf, name, signal));
  }

  const paragraphs = text
    .split(/\r\n|[\n\r]/u)
    .map((value) => paragraphLayout(value.trim().replace(/\s+/gu, " "), faces));
  const fullLines = paragraphs.map((p) => p.lineAt(0, p.text.length));
  const inkHeight =
    Math.max(...fullLines.map((l) => l.top)) -
    Math.min(...fullLines.map((l) => l.bottom));
  if (!inkHeight) return;
  const desired = Math.min(mm(20) / inkHeight, 100);
  const whole = fullLines[0];
  const singleSize = Math.min(desired, maxWidth / (whole.right - whole.left));
  // Keep ordinary names on one line. Wrap longer names before they become small.
  let size =
    singleSize >= 38 && !/[\r\n]/u.test(text)
      ? singleSize
      : Math.min(desired, 38);
  for (; ; size = Math.max(minSize, size - 2)) {
    const fits = (line: Line) => {
      return (line.right - line.left) * size <= maxWidth + 0.0001;
    };
    const lines: Line[] = [];
    const leading = Math.max(1.15, inkHeight + 0.16) * size;
    const maxLines = Math.max(
      1,
      1 + Math.floor((maxTitleHeight - inkHeight * size) / leading),
    );
    let truncated = false;
    for (const line of wrap(paragraphs, fits)) {
      if (lines.length === maxLines || !fits(line)) {
        if (size <= minSize) {
          // A single over-wide grapheme cannot be split safely.
          const last =
            lines.length === maxLines
              ? lines.pop()!
              : line.lineAt(line.start, line.start);
          const chars = Array.from(
            graphemes.segment(last.text),
            (g) => g.segment,
          );
          const ellipsized = () =>
            last.lineAt(
              last.start,
              last.start + chars.join("").trimEnd().length,
              true,
            );
          let shortened = ellipsized();
          while (!fits(shortened)) {
            chars.pop();
            shortened = ellipsized();
          }
          lines.push(shortened);
        }
        truncated = true;
        break;
      }
      lines.push(line);
    }
    if (truncated && size > minSize) continue;
    const top = Math.max(
      ...lines.map((line, i) => line.top * size - i * leading),
    );
    const bottom = Math.min(
      ...lines.map((line, i) => line.bottom * size - i * leading),
    );
    return {
      height: top - bottom,
      draw(page: PDFPage, inkBottom: number) {
        lines.forEach((line, i) => {
          const x = (page.getWidth() - (line.left + line.right) * size) / 2;
          for (const run of line.runs)
            page.drawText(run.text, {
              x: x + run.x * size,
              y: inkBottom - bottom - i * leading,
              size,
              font: run.face.font,
              color: rgb(25 / 255, 38 / 255, 37 / 255),
            });
        });
      },
    };
  }
}
