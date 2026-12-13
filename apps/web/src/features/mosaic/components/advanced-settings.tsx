import type { ReactNode } from "react";

type Props = {
  recoveryPreference: ReactNode;
  multiple: boolean;
  rows: number;
  columns: number;
  width: number;
  height: number;
  changeLayout: (layout: {
    multiple?: boolean;
    rows?: number;
    columns?: number;
  }) => void;
};
export function AdvancedSettings({
  recoveryPreference,
  multiple,
  rows,
  columns,
  width,
  height,
  changeLayout,
}: Props) {
  return (
    <details className="advanced-settings">
      <summary>Advanced settings</summary>
      <section className="setting-section">
        <label className="check-row multi-baseplates-toggle">
          <input
            type="checkbox"
            checked={multiple}
            onChange={(event) =>
              changeLayout({ multiple: event.target.checked })
            }
          />
          Experimental: multiple baseplates
        </label>
        {multiple && (
          <div className="baseplate-layout">
            <div className="baseplate-grid-controls">
              <label className="field-label">
                Columns (X)
                <select
                  className="field"
                  value={columns}
                  onChange={(event) =>
                    changeLayout({
                      columns: Number(event.target.value),
                    })
                  }
                >
                  {[1, 2, 3].map((count) => (
                    <option key={count} value={count}>
                      {count}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field-label">
                Rows (Y)
                <select
                  className="field"
                  value={rows}
                  onChange={(event) =>
                    changeLayout({ rows: Number(event.target.value) })
                  }
                >
                  {[1, 2, 3].map((count) => (
                    <option key={count} value={count}>
                      {count}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="baseplate-layout-summary">
              <span
                className="baseplate-mini-grid"
                aria-hidden="true"
                style={{
                  gridTemplateColumns: `repeat(${columns}, 1fr)`,
                }}
              >
                {Array.from({ length: columns * rows }, (_, index) => (
                  <span key={index} />
                ))}
              </span>
              <span>
                {width} × {height} studs · {columns * rows}{" "}
                {columns * rows === 1 ? "baseplate" : "baseplates"}
              </span>
            </div>
          </div>
        )}
      </section>
      {recoveryPreference && (
        <section className="setting-section">{recoveryPreference}</section>
      )}
    </details>
  );
}
