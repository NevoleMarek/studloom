import { useCallback, useEffect, useRef, useState } from "react";

export function useProjectEdits() {
  const revision = useRef(0);
  const saved = useRef(0);
  const [editRevision, setEditRevision] = useState(0);
  const [dirty, setDirty] = useState(false);
  const edited = useCallback(() => {
    setEditRevision(++revision.current);
    setDirty(true);
  }, []);
  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  return {
    edited,
    editRevision,
    hasUnsavedChanges: () => saved.current !== revision.current,
    captureSaveRevision: () => {
      const downloadedRevision = revision.current;
      return () => {
        saved.current = downloadedRevision;
        setDirty(revision.current !== downloadedRevision);
      };
    },
  };
}
