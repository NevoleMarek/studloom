import type { ProjectOpen } from "./use-project-recovery";
import { useState } from "react";
import type { MosaicProject } from "../lib/mosaic-project";
import { MosaicEditor } from "./mosaic-editor";

export function MosaicCreator() {
  const [session, setSession] = useState<{
    key: number;
    project?: MosaicProject;
    projectOpen?: ProjectOpen;
  }>({ key: 0 });
  return (
    <>
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {session.project && <span key={session.key}>Project opened.</span>}
      </div>
      <MosaicEditor
        key={session.key}
        initial={session.project}
        projectOpen={session.projectOpen}
        onOpen={(project, projectOpen) =>
          setSession((current) => ({
            key: current.key + 1,
            project,
            projectOpen,
          }))
        }
      />
    </>
  );
}
