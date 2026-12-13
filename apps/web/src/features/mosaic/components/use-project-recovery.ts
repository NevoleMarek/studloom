import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createRecoveryCopy, type MosaicProject } from "../lib/mosaic-project";
import {
  DraftConflict,
  openRecoveryDatabase,
  readDraft,
  writeDraft,
  type LocalDraft,
} from "../lib/project-recovery";

export type ProjectOpen = { source: "file" | "recovery"; version?: string };

export function useProjectRecovery(
  revision: number,
  snapshot: () => MosaicProject,
  opened?: ProjectOpen,
) {
  const initialVersion = opened?.version;
  const hasOpenedProject = !!opened;
  const [conflict, setConflict] = useState(false);
  const [record, setRecord] = useState<LocalDraft | null>(null);
  const [offered, setOffered] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [persisted, setPersisted] = useState(
    opened?.source === "file" ? -1 : 0,
  );
  const latest = useRef(snapshot);
  const connection = useRef<IDBDatabase | null>(null);
  const version = useRef("");
  const scheduled = useRef<number | null>(null);
  useLayoutEffect(() => {
    latest.current = snapshot;
  });
  useEffect(() => {
    let active = true;
    let database: IDBDatabase | undefined;
    async function load() {
      try {
        database = await openRecoveryDatabase();
        if (!active) {
          database.close();
          return;
        }
        const draft = await readDraft(database);
        if (!active) return;
        connection.current = database;
        version.current = draft.version;
        scheduled.current = null;
        setOffered(!!draft.copy && draft.version !== initialVersion);
        setRecord(draft);
        setError("");
      } catch {
        if (active)
          setError(
            "Local recovery is unavailable. Use Save to keep a project file.",
          );
      }
    }
    void load();
    return () => {
      active = false;
      connection.current = null;
      database?.close();
    };
  }, [initialVersion, attempt]);

  const persist = useCallback(
    (edit: number, enabled: boolean) => {
      const db = connection.current;
      if (!db) return;
      let target: string | undefined;
      try {
        const { next, done } = writeDraft(db, version.current, {
          enabled,
          copy:
            enabled && (edit > 0 || hasOpenedProject)
              ? createRecoveryCopy(latest.current())
              : null,
        });
        target = version.current = next.version;
        scheduled.current = edit;
        done
          .then(() => {
            if (db !== connection.current || version.current !== next.version)
              return;
            setPersisted(edit);
            setRecord(next);
            setOffered(false);
            setConflict(false);
            setError("");
            setBusy(false);
          })
          .catch(failed);
      } catch (cause) {
        failed(cause);
      }
      function failed(cause: unknown) {
        if (db !== connection.current || (target && version.current !== target))
          return;
        scheduled.current = null;
        setBusy(false);
        setRecord(null);
        if (cause instanceof DraftConflict) {
          setConflict(true);
          setError("");
          setAttempt((n) => n + 1);
        } else {
          setError(
            "Could not update local recovery. Use Save to keep a project file.",
          );
        }
      }
    },
    [hasOpenedProject],
  );

  useLayoutEffect(() => {
    if (
      record?.enabled &&
      !offered &&
      !busy &&
      revision !== persisted &&
      scheduled.current !== revision
    ) {
      persist(revision, true);
    }
  }, [revision, record, offered, busy, persisted, persist]);

  function choose(enabled: boolean) {
    if (!record || busy) return;
    setBusy(true);
    persist(revision, enabled);
  }
  return {
    record,
    offered,
    conflict,
    error,
    busy,
    toggle: () => choose(!record?.enabled),
    keep: () => choose(true),
    retry: () => setAttempt((n) => n + 1),
  };
}
