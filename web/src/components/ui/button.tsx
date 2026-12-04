import * as React from "react";
import { cn } from "@/lib/cn";

type ButtonVariant = "default" | "brand" | "accent" | "outline" | "ghost" | "dark";
type ButtonSize = "default" | "sm" | "lg";

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  default:
    "bg-sl-ink text-white border border-sl-ink hover:bg-sl-secondary hover:border-sl-secondary",
  brand:
    "bg-sl-brand text-white border border-sl-brand hover:bg-sl-brand-hover hover:border-sl-brand-hover",
  accent:
    "bg-sl-brand text-white border border-sl-brand hover:bg-sl-brand-hover hover:border-sl-brand-hover",
  outline:
    "bg-sl-surface text-sl-ink border border-sl-hairline-strong hover:border-sl-ink hover:bg-sl-recessed",
  ghost:
    "bg-transparent text-sl-secondary border border-transparent hover:bg-sl-recessed hover:text-sl-ink",
  dark:
    "bg-sl-cmd text-white border border-sl-cmd-border hover:border-white hover:bg-sl-cmd-surface",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  default: "min-h-[44px] px-4 py-2 text-sm",
  sm: "min-h-[38px] px-3 py-1.5 text-xs",
  lg: "min-h-[48px] px-6 py-3 text-sm",
};

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

export function Button({
  className,
  variant = "default",
  size = "default",
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      data-slot="button"
      className={cn(
        "inline-flex shrink-0 items-center justify-center gap-2 rounded-none font-semibold whitespace-nowrap transition-[color,background-color,border-color,opacity] duration-150 [transition-timing-function:var(--ease-out)] outline-none focus-visible:ring-2 focus-visible:ring-sl-brand focus-visible:ring-offset-1 [-webkit-tap-highlight-color:transparent] active:opacity-90 disabled:pointer-events-none disabled:opacity-45",
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className
      )}
      {...props}
    />
  );
}
