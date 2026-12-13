import { type ComponentProps, useId } from "react";
import { cn } from "@/lib/utils";

type InputProps = Omit<ComponentProps<"input">, "id" | "aria-invalid" | "aria-describedby"> & {
  label: string;
  error?: string | undefined;
};

export function Input({ label, error, className, ...props }: InputProps) {
  const id = useId();
  const errorId = `${id}-error`;
  const invalid = error !== undefined;

  return (
    <div className={cn("flex w-full min-w-0 flex-col gap-2", className)}>
      <label htmlFor={id} className="text-sm leading-none font-medium text-foreground">
        {label}
      </label>
      <input
        {...props}
        id={id}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? errorId : undefined}
        className="h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-3 text-base text-foreground shadow-xs transition-shadow outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 md:text-sm"
      />
      {invalid && (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
