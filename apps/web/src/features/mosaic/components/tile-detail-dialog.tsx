import * as Dialog from "@radix-ui/react-dialog";
import { useRef } from "react";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: React.ReactNode;
};

export function TileDetailDialog({
  open,
  onOpenChange,
  title,
  children,
}: Props) {
  const returnFocus = useRef<HTMLElement | null>(null);
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/40" />
        <Dialog.Content
          className="piece-dialog"
          onOpenAutoFocus={() => {
            returnFocus.current =
              document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null;
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (returnFocus.current?.isConnected) returnFocus.current.focus();
          }}
        >
          <div className="flex flex-col gap-3">
            <Dialog.Title className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
              {title}
            </Dialog.Title>
            <Dialog.Description className="sr-only">
              Part and color details for the selected mosaic placement.
            </Dialog.Description>
            {children}
            <Dialog.Close asChild>
              <button type="button" className="button secondary">
                Close
              </button>
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
