import type { ReactNode } from "react";

type Props = {
  area: number;
  limitCopies: boolean;
  maxCopies: number;
  capInput: string;
  onEnableLimit: (enabled: boolean) => void;
  onCapInput: (value: string) => void;
  validateCap: () => void;
  stepCap: (delta: number) => void;
  invalid: boolean;
  error: ReactNode;
};

export function RepetitionLimit({
  area,
  limitCopies,
  maxCopies,
  capInput,
  onEnableLimit,
  onCapInput,
  validateCap,
  stepCap,
  invalid,
  error,
}: Props) {
  return (
    <>
      <label className="check-row">
        <input
          type="checkbox"
          checked={limitCopies}
          onChange={(event) => onEnableLimit(event.target.checked)}
        />
        Limit repeated pieces
      </label>
      {limitCopies && (
        <div className="mosaic-cap-field">
          <label htmlFor="copy-limit">Maximum copies per part and color</label>
          <div className="copy-stepper">
            <button
              type="button"
              className="button secondary"
              aria-label="Decrease maximum copies"
              disabled={maxCopies <= 1}
              onClick={() => stepCap(-1)}
            >
              −
            </button>
            <input
              id="copy-limit"
              type="number"
              min="1"
              max={area}
              step="1"
              inputMode="numeric"
              value={capInput}
              className="field"
              aria-label="Maximum copies per part and color"
              aria-invalid={invalid}
              aria-describedby="copy-limit-error"
              onChange={(event) => onCapInput(event.target.value)}
              onBlur={validateCap}
              onKeyDown={(event) => {
                if (event.key === "Enter") validateCap();
              }}
            />
            <button
              type="button"
              className="button secondary"
              aria-label="Increase maximum copies"
              disabled={maxCopies >= area}
              onClick={() => stepCap(1)}
            >
              +
            </button>
          </div>
          {error}
        </div>
      )}
    </>
  );
}
