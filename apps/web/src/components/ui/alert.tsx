import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Alert({ className, ...props }: ComponentProps<"p">) {
  return (
    <p
      role="alert"
      {...props}
      className={cn(
        "w-full rounded-lg border border-destructive/50 bg-card px-4 py-3 text-sm wrap-anywhere text-destructive",
        className,
      )}
    />
  );
}
