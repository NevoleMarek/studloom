import { type VariantProps, cva } from "class-variance-authority";
import { cn } from "@/lib/utils";

const spinnerVariants = cva(
  "inline-block shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent",
  {
    variants: {
      size: {
        sm: "size-3.5",
        default: "size-5",
      },
    },
    defaultVariants: {
      size: "default",
    },
  },
);

type SpinnerProps = VariantProps<typeof spinnerVariants> & {
  label?: string;
  className?: string;
};

export function Spinner({ size, label, className }: SpinnerProps) {
  const spinner = <span aria-hidden className={cn(spinnerVariants({ size }), className)} />;
  if (label === undefined) {
    return spinner;
  }
  return (
    <output aria-label={label} className="inline-flex">
      {spinner}
    </output>
  );
}
