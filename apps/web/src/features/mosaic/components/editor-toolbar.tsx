import type { ReactNode } from "react";

export function EditorToolbar({
  label,
  className = "",
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={`workspace-tab-toolbar ${className}`.trim()}
    >
      {children}
    </div>
  );
}
