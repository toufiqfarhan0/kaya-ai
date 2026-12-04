import * as React from "react";
import { cn } from "@/lib/cn";

export function Input({
  className,
  type = "text",
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      type={type}
      data-ui="input"
      className={cn(
        "min-h-[44px] w-full min-w-0 rounded-inner border border-sl-hairline-strong bg-sl-surface px-3.5 py-2 text-base sm:text-sm text-sl-ink placeholder:text-sl-mute focus-visible:outline-2 focus-visible:outline-[var(--color-focus)] focus-visible:outline-offset-[-2px] transition-[border-color] duration-150 disabled:cursor-not-allowed disabled:opacity-55",
        className
      )}
      {...props}
    />
  );
}
