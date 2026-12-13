import { createLink } from "@tanstack/react-router";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

function Anchor({ className, children, ...props }: ComponentProps<"a">) {
  return (
    <a
      {...props}
      className={cn(
        "rounded-sm text-foreground underline decoration-muted-foreground underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
        className,
      )}
    >
      {children}
    </a>
  );
}

export const TextLink = createLink(Anchor);
