import { useState } from "react";
import type { MosaicProject } from "../lib/mosaic-project";

type Snapshot = Pick<MosaicProject, "selection" | "preferences">;
type Timeline = { undo: Snapshot[]; redo: Snapshot[] };

export function useCollectionHistory() {
  const [timeline, setTimeline] = useState<Timeline>({ undo: [], redo: [] });
  function record(before: Snapshot) {
    setTimeline({
      undo: [...timeline.undo.slice(-49), before],
      redo: [],
    });
  }
  function travel(direction: keyof Timeline, current: Snapshot) {
    const from = timeline[direction];
    const next = from.at(-1);
    if (!next) return;
    const other = direction === "undo" ? "redo" : "undo";
    setTimeline({
      ...timeline,
      [direction]: from.slice(0, -1),
      [other]: [...timeline[other], current],
    });
    return next;
  }
  return {
    record,
    travel,
    canUndo: !!timeline.undo.length,
    canRedo: !!timeline.redo.length,
  };
}
