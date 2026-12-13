import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function List({ className, ...props }: ComponentProps<"ul">) {
  return (
    <ul
      {...props}
      className={cn(
        "w-full divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-sm",
        className,
      )}
    />
  );
}

export function ListItem({ className, ...props }: ComponentProps<"li">) {
  return (
    <li {...props} className={cn("px-4 py-3 wrap-anywhere text-card-foreground", className)} />
  );
}
