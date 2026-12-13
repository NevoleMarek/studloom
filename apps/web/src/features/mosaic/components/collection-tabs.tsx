import { useRef } from "react";
const views = ["browse", "selected"] as const;
export type CollectionView = (typeof views)[number];
export function CollectionTabs({
  tabsId,
  view,
  onChange,
}: {
  tabsId: string;
  view: CollectionView;
  onChange: (view: CollectionView) => void;
}) {
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  return (
    <div role="tablist" aria-label="Catalog view" className="collection-tabs">
      {views.map((item, index) => (
        <button
          key={item}
          ref={(node) => {
            tabRefs.current[index] = node;
          }}
          type="button"
          role="tab"
          id={`${tabsId}-${item}`}
          aria-controls={`${tabsId}-results`}
          aria-selected={view === item}
          tabIndex={view === item ? 0 : -1}
          className="button secondary"
          onClick={() => onChange(item)}
          onKeyDown={(event) => {
            if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key))
              return;
            event.preventDefault();
            const next =
              event.key === "Home"
                ? 0
                : event.key === "End"
                  ? views.length - 1
                  : (index +
                      (event.key === "ArrowRight" ? 1 : -1) +
                      views.length) %
                    views.length;
            onChange(views[next]);
            tabRefs.current[next]?.focus();
          }}
        >
          {item === "browse" ? "Browse" : "Selected"}
        </button>
      ))}
    </div>
  );
}
