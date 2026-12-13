import {
  PDFArray,
  PDFDict,
  type PDFDocument,
  PDFName,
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
