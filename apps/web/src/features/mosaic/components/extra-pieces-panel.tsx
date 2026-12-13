import * as Dialog from "@radix-ui/react-dialog";
import { useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import {
  MAX_EXTRA_QUANTITY,
  type ExtraPiece,
  type TileCatalogEntry,
} from "../lib/mosaic-types";
import { entryKey } from "./basic-selection";
import { PieceLabel } from "./extra-piece-label";
import { ExtraPages } from "./extra-piece-pages";
import { PiecePicker } from "./extra-piece-picker";
import styles from "./extra-pieces-panel.module.css";

const PAGE_SIZE = 25;

function QuantityField({
  item,
  onChange,
}: {
  item: ExtraPiece;
  onChange: (quantity: number) => void;
}) {
  const errorId = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  function commit(input: HTMLInputElement) {
    if (input.validity.valid && Number.isInteger(input.valueAsNumber)) {
      if (item.quantity !== input.valueAsNumber) onChange(input.valueAsNumber);
      setDraft(null);
      setInvalid(false);
    } else {
      setInvalid(true);
    }
  }
  return (
    <div>
      <label className={styles.quantity}>
        Qty
        <input
          className="field"
          type="number"
          min={1}
          max={MAX_EXTRA_QUANTITY}
          step={1}
          required
          inputMode="numeric"
          enterKeyHint="done"
          value={draft ?? item.quantity}
          aria-label={`Quantity for ${item.entry.part_name}, ${item.entry.color_name}`}
          aria-invalid={invalid}
          aria-describedby={invalid ? errorId : undefined}
          onChange={(event) => {
            setDraft(event.currentTarget.value);
            setInvalid(false);
          }}
          onBlur={(event) => commit(event.currentTarget)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              commit(event.currentTarget);
            }
          }}
        />
      </label>
      {invalid && (
        <p id={errorId} role="alert" className="error-text">
          Enter a whole number from 1 to{" "}
          {MAX_EXTRA_QUANTITY.toLocaleString("en-US")}.
        </p>
      )}
    </div>
  );
}

export function ExtraPiecesPanel({
  extras,
  onChange,
  availableEntries,
}: {
  extras: ExtraPiece[];
  onChange: (next: ExtraPiece[]) => void;
  availableEntries: TileCatalogEntry[];
}) {
  const [open, setOpen] = useState(false);
  const [offset, setOffset] = useState(0);
  const pageOffset = Math.min(
    offset,
    Math.max(0, Math.floor((extras.length - 1) / PAGE_SIZE) * PAGE_SIZE),
  );
  const addButton = useRef<HTMLButtonElement>(null);
  const removeButtons = useRef(new Map<string, HTMLButtonElement>());
  function remove(index: number) {
    const next = extras.filter((_, position) => position !== index);
    const focusIndex = Math.min(index, next.length - 1);
    flushSync(() => {
      setOffset(Math.max(0, Math.floor(focusIndex / PAGE_SIZE) * PAGE_SIZE));
      onChange(next);
    });
    const target = next[focusIndex];
    (target
      ? removeButtons.current.get(entryKey(target.entry))
      : addButton.current
    )?.focus();
  }
  return (
    <aside aria-label="Extra pieces" className={styles.panel}>
      <h2>Extra pieces</h2>
      <p className="secondary-text">Choose pieces to place on top by hand.</p>
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Trigger ref={addButton} className="button secondary">
          Add extra piece
        </Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/40" />
          <PiecePicker
            extras={extras}
            availableEntries={availableEntries}
            onAdd={(entry) => {
              const found = extras.find(
                (item) => entryKey(item.entry) === entryKey(entry),
              );
              onChange(
                found
                  ? extras.map((item) =>
                      item === found
                        ? {
                            ...item,
                            quantity: Math.min(
                              item.quantity + 1,
                              MAX_EXTRA_QUANTITY,
                            ),
                          }
                        : item,
                    )
                  : [...extras, { entry, quantity: 1 }],
              );
              const index = found ? extras.indexOf(found) : extras.length;
              setOffset(Math.floor(index / PAGE_SIZE) * PAGE_SIZE);
              setOpen(false);
            }}
          />
        </Dialog.Portal>
      </Dialog.Root>
      {!!extras.length && (
        <ul className={styles.extras} aria-label="Added extra pieces">
          {extras
            .slice(pageOffset, pageOffset + PAGE_SIZE)
            .map((item, index) => (
              <li key={entryKey(item.entry)}>
                <PieceLabel entry={item.entry} />
                <div className={styles.controls}>
                  <QuantityField
                    item={item}
                    onChange={(quantity) =>
                      onChange(
                        extras.map((row) =>
                          row === item ? { ...row, quantity } : row,
                        ),
                      )
                    }
                  />
                  <button
                    type="button"
                    className="button secondary"
                    aria-label={`Remove ${item.entry.part_name}, ${item.entry.color_name}`}
                    ref={(button) => {
                      const key = entryKey(item.entry);
                      if (button) removeButtons.current.set(key, button);
                      else removeButtons.current.delete(key);
                    }}
                    onClick={() => remove(pageOffset + index)}
                  >
                    Remove
                  </button>
                </div>
              </li>
            ))}
        </ul>
      )}
      <ExtraPages
        label="Added extra piece pages"
        offset={pageOffset}
        total={extras.length}
        limit={PAGE_SIZE}
        onPage={setOffset}
      />
    </aside>
  );
}
