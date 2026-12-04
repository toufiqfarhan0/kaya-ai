import * as React from "react";
import { cn } from "@/lib/cn";

type ButtonVariant = "default" | "brand" | "accent" | "outline" | "ghost" | "dark";
type ButtonSize = "default" | "sm" | "lg";

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  default: "co-btn-ink",
  brand: "co-btn-ink",
  accent: "co-btn-ink",
  outline: "co-btn-card",
  ghost:
    "bg-transparent text-sl-secondary hover:bg-sl-recessed hover:text-sl-ink rounded-stock",
  dark: "co-btn-ink",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  default: "min-h-[44px] px-5 py-2 text-sm",
  sm: "min-h-[38px] px-3.5 py-1.5 text-xs",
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
      data-ui="button"
      className={cn(
        "inline-flex shrink-0 items-center justify-center gap-2 rounded-stock font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[var(--color-focus)] focus-visible:outline-offset-2 [-webkit-tap-highlight-color:transparent] disabled:pointer-events-none disabled:opacity-55 disabled:cursor-not-allowed",
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className
      )}
      {...props}
    />
  );
}
