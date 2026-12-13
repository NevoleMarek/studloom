import { type VariantProps, cva } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const textVariants = cva("wrap-anywhere", {
  variants: {
    tone: {
      default: "text-foreground",
      muted: "text-muted-foreground",
    },
  },
  defaultVariants: {
    tone: "default",
  },
});

export function Text({
  className,
  tone,
  ...props
}: ComponentProps<"p"> & VariantProps<typeof textVariants>) {
  return <p {...props} className={cn(textVariants({ tone }), className)} />;
}

const headingVariants = cva("font-semibold wrap-anywhere text-foreground", {
  variants: {
    level: {
      1: "text-3xl tracking-tight",
      2: "text-xl",
    },
  },
});

export function Heading({ className, level, ...props }: ComponentProps<"h1"> & { level: 1 | 2 }) {
  const Element = `h${level}` as const;
  return <Element {...props} className={cn(headingVariants({ level }), className)} />;
}
