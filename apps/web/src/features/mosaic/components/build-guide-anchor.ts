import { rgb, type PDFPage } from "pdf-lib";
import type { GuideRegion } from "./build-guide-plan";

export const ANCHOR_INK = rgb(0.03, 0.22, 0.48);
const edgeInk = rgb(0.34, 0.38, 0.36);

/** Mark real plate edges only. Each tick registers one stud center, even
 * where an installed piece hides the stud. Blue ticks align with the starter. */
export function drawGuideEdges(
  page: PDFPage,
  view: GuideRegion,
  size: number,
  screen: (x: number, y: number) => { x: number; y: number },
  starter?: GuideRegion,
) {
  const right = view.x + view.width;
  const bottom = view.y + view.height;
  const edge = (horizontal: boolean, at: number, direction: number) => {
    if (at % size !== 0) return;
    const point = (along: number) =>
      horizontal ? screen(along, at) : screen(at, along);
    const start = horizontal ? view.x : view.y;
    const end = horizontal ? right : bottom;
    page.drawLine({
      start: point(start),
      end: point(end),
      color: edgeInk,
      thickness: 0.75,
    });
    for (let stud = start; stud < end; stud++) {
      const selected =
        starter &&
        (horizontal
          ? stud >= starter.x && stud < starter.x + starter.width
          : stud >= starter.y && stud < starter.y + starter.height);
      const length = selected ? 4 : stud % 4 === 0 ? 3 : 1.5;
      const mark = point(stud + 0.5);
      page.drawLine({
        start: mark,
        end: {
          x: mark.x + (horizontal ? 0 : direction * length),
          y: mark.y + (horizontal ? direction * length : 0),
        },
        color: selected ? ANCHOR_INK : edgeInk,
        thickness: selected ? 1.2 : 0.55,
      });
    }
  };
  edge(true, view.y, 1);
  edge(true, bottom, -1);
  edge(false, view.x, -1);
  edge(false, right, 1);
}
