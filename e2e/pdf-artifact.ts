import {
  PDFArray,
  PDFDict,
  type PDFDocument,
  PDFName,
  PDFNumber,
  PDFRawStream,
  decodePDFRawStream,
} from "pdf-lib";

export function pageOperators(pdf: PDFDocument, index: number) {
  const contents = pdf.getPage(index).node.lookup(PDFName.of("Contents"));
  const streams = contents instanceof PDFArray ? contents.asArray() : [contents];
  return streams
    .map((ref) => {
      const stream = pdf.context.lookup(ref);
      if (!(stream instanceof PDFRawStream)) {
        throw new Error("Missing PDF page content stream");
      }
      return new TextDecoder().decode(decodePDFRawStream(stream).decode());
    })
    .join("\n");
}

export function coverImage(resources: PDFDict, alias = "") {
  const xObjects = resources.lookup(PDFName.of("XObject"), PDFDict);
  const image = xObjects.lookup(PDFName.of(alias));
  if (!(image instanceof PDFRawStream)) {
    throw new Error("Missing PDF cover image");
  }
  return image;
}

/** Sample the tile face, halfway into a stud rather than on a center seam. */
export function pageImageColor(pdf: PDFDocument, index: number): [number, number, number] {
  const resources = pdf.getPage(index).node.lookup(PDFName.of("Resources"), PDFDict);
  const alias = /^\/(?<image>\S+) Do$/mu.exec(pageOperators(pdf, index))?.groups?.image;
  const image = coverImage(resources, alias);
  const pixel = (dimension: string) =>
    Math.floor(image.dict.lookup(PDFName.of(dimension), PDFNumber).asNumber() * (16.5 / 32));
  const width = image.dict.lookup(PDFName.of("Width"), PDFNumber).asNumber();
  const offset = (pixel("Height") * width + pixel("Width")) * 3;
  const rgb = decodePDFRawStream(image).decode();
  return [Number(rgb[offset]), Number(rgb[offset + 1]), Number(rgb[offset + 2])];
}
