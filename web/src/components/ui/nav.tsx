import React from "react";
import Link from "next/link";
import { cn } from "@/lib/cn";

export interface NavItem {
  label: string;
  href: string;
}

interface NavBarProps {
  items: NavItem[];
  activePath?: string;
  className?: string;
}

export function NavBar({ items, activePath = "/", className }: NavBarProps) {
  return (
    <header
      className={cn(
        "sticky top-0 z-[var(--z-sticky-nav)] border-b border-sl-hairline bg-sl-canvas/95 px-4 sm:px-8",
        className
      )}
    >
      <div className="max-w-[1312px] mx-auto flex items-center justify-between gap-4 min-h-[64px] py-2.5">
        <Link
          href="/"
          aria-label="SiteLens home"
          className="flex items-center gap-2.5 shrink-0 group min-h-[44px] pr-2"
        >
          <span
            aria-hidden="true"
            className="w-2.5 h-2.5 rounded-none shrink-0"
            style={{ backgroundColor: "var(--color-mark)" }}
          />
          <span className="font-display text-[17px] font-semibold tracking-tight text-sl-ink whitespace-nowrap">
            SiteLens
          </span>
        </Link>

        <div className="flex items-center gap-6 shrink-0">
          <nav aria-label="Primary" className="hidden md:flex items-center gap-6 text-sm font-medium text-sl-secondary">
            {items.map((item) => {
              const isActive = activePath === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "whitespace-nowrap min-h-[44px] inline-flex items-center px-1 hover:text-sl-ink hover:underline transition-colors duration-150",
                    isActive ? "text-sl-brand font-semibold underline" : ""
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <Link
            href="/workbench"
            aria-current={activePath === "/workbench" ? "page" : undefined}
            className={cn(
              "inline-flex items-center justify-center min-h-[44px] px-4 py-2 text-sm font-medium whitespace-nowrap",
              activePath === "/workbench" ? "co-btn-ink" : "co-btn-card"
            )}
          >
            Live workbench
          </Link>
        </div>
      </div>

      {/* Compact mobile navigation links below header bar on small screens */}
      <nav
        aria-label="Mobile sections"
        className="md:hidden border-t border-sl-hairline bg-sl-recessed/70 -mx-4 px-4 py-1 flex items-center justify-center gap-4 overflow-x-auto text-xs font-medium text-sl-secondary"
      >
        {items.map((item) => {
          const isActive = activePath === item.href;
          return (
            <Link
              key={`mob-${item.href}`}
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "whitespace-nowrap min-h-[44px] inline-flex items-center px-2 hover:text-sl-ink hover:underline transition-colors duration-150",
                isActive ? "text-sl-brand font-semibold underline" : ""
              )}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
