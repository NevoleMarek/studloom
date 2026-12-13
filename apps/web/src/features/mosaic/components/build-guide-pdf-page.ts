import { rgb, type PDFDocument, type PDFPage, type PDFFont } from "pdf-lib";

export const mm = (value: number) => (value * 72) / 25.4;
export const PAGE = { width: mm(270), height: mm(192) };
export const FRAME = {
  left: mm(10),
  bottom: mm(22),
  width: mm(250),
  height: mm(132),
};
export const HEX = {
  paper: "E3E4DF",
  foundation: "D8DCD3",
  ink: "192625",
  secondary: "58615B",
  contour: "D41416",
  under: "F7F6EF",
};
export const color = (hex: string) =>
  rgb(
    ...([0, 2, 4].map(
      (offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255,
    ) as [number, number, number]),
  );
export function createGuidePage(
  pdf: PDFDocument,
  regular: PDFFont,
  bold: PDFFont,
  serif: PDFFont,
  check: () => void,
) {
  const text = (
    page: PDFPage,
    value: string,
    x: number,
    y: number,
    size = 10,
    font: PDFFont = regular,
    secondary = false,
  ) =>
    page.drawText(value, {
      x,
      y,
      size,
      font,
      color: color(secondary ? HEX.secondary : HEX.ink),
    });
  const right = (
    page: PDFPage,
    value: string,
    x: number,
    y: number,
    size: number,
    font: PDFFont = regular,
  ) =>
    text(page, value, x - font.widthOfTextAtSize(value, size), y, size, font);
  const centered = (
    page: PDFPage,
    value: string,
    x: number,
    y: number,
    size: number,
    font: PDFFont = regular,
  ) =>
    text(
      page,
      value,
      x - font.widthOfTextAtSize(value, size) / 2,
      y,
      size,
      font,
    );
  const page = (paper = HEX.paper) => {
    check();
    const result = pdf.addPage([PAGE.width, PAGE.height]);
    result.drawRectangle({
      x: 0,
      y: 0,
      width: PAGE.width,
      height: PAGE.height,
      color: color(paper),
    });
    return result;
  };

  return { page, text, centered, right, regular, bold, serif };
}

export type GuidePage = ReturnType<typeof createGuidePage>;
