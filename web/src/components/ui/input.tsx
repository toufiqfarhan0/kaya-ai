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
      data-slot="input"
      className={cn(
        "min-h-[44px] w-full min-w-0 rounded-none border border-sl-hairline-strong bg-sl-surface px-3 py-2 text-base sm:text-sm text-sl-ink placeholder:text-sl-mute outline-none transition-[border-color] duration-150 focus:border-sl-ink disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    />
  );
}
