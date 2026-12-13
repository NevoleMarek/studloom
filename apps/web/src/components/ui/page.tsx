import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Page({ className, ...props }: ComponentProps<"main">) {
  return <main {...props} className={cn("mx-auto max-w-2xl px-4 py-8", className)} />;
}
