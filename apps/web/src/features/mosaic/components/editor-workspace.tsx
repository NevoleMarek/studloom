import { BrandHeading } from "./brand-heading";
import type { ReactNode, RefObject } from "react";

type Props = {
  tab: number;
  setTab: (tab: number) => void;
  openSettings: () => void;
  workspaceRef: RefObject<HTMLElement | null>;
  settingsRef: RefObject<HTMLButtonElement | null>;
  tabRefs: RefObject<(HTMLButtonElement | null)[]>;
  notice: ReactNode;
  children: ReactNode;
};

export function EditorWorkspace({
  tab,
  setTab,
  openSettings,
  workspaceRef,
  settingsRef,
  tabRefs,
  notice,
  children,
}: Props) {
  return (
    <main
      id="workspace"
      tabIndex={-1}
      ref={workspaceRef}
      className="output-workspace"
    >
      <header className="workspace-header">
        <div className="mobile-toolbar">
          <BrandHeading />
          <button
            ref={settingsRef}
            type="button"
            className="button secondary"
            onClick={openSettings}
          >
            Settings
          </button>
        </div>
        {notice}
        <div
          role="tablist"
          aria-label="Workspace views"
          className="output-tabs"
          onKeyDown={(event) => {
            const next =
              event.key === "Home"
                ? 0
                : event.key === "End"
                  ? 3
                  : event.key === "ArrowRight"
                    ? (tab + 1) % 4
                    : event.key === "ArrowLeft"
                      ? (tab + 3) % 4
                      : null;
            if (next !== null) {
              event.preventDefault();
              setTab(next);
              tabRefs.current[next]?.focus();
            }
          }}
        >
          {["Image", "Brush", "Mosaic", "Buying List"].map((label, index) => (
            <button
              type="button"
              role="tab"
              key={label}
              id={`output-tab-${index}`}
              aria-selected={tab === index}
              aria-controls={`output-panel-${index}`}
              tabIndex={tab === index ? 0 : -1}
              ref={(node) => {
                tabRefs.current[index] = node;
              }}
              onClick={() => setTab(index)}
            >
              {label}
            </button>
          ))}
        </div>
      </header>
      {children}
    </main>
  );
}
