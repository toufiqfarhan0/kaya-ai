import React from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/cn";

export interface NavItem {
  label: string;
  href: string;
}

interface NavBarProps {
  items: NavItem[];
  meta?: string;
  liveDot?: boolean;
  className?: string;
}

export function NavBar({ items, meta, liveDot = false, className }: NavBarProps) {
  return (
    <header
      className={cn(
        "sticky top-0 z-30 border-b border-sl-cmd-border bg-sl-cmd text-white",
        className
      )}
    >
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 min-h-14 py-2.5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <Link href="/" className="flex items-center gap-2.5 shrink-0 group">
          <span
            aria-hidden="true"
            className="w-2.5 h-2.5 rounded-none bg-sl-brand-bright group-hover:bg-white transition-colors duration-150 shrink-0"
          />
          <span className="text-[15px] font-bold text-white">
            SiteLens
          </span>
        </Link>

        <nav aria-label="Primary" className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm font-medium">
          {items.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="whitespace-nowrap py-1 text-sl-cmd-mute hover:text-white transition-colors duration-150"
            >
              {item.label}
            </a>
          ))}
          <Link
            href="/workbench"
            className="hidden sm:inline-flex items-center gap-1.5 whitespace-nowrap border-b border-sl-brand pb-0.5 text-sm font-semibold text-white hover:text-sl-brand-bright transition-colors duration-150"
          >
            Field cockpit
            <ArrowUpRight className="w-3.5 h-3.5 text-sl-brand-bright" strokeWidth={1.75} aria-hidden="true" />
          </Link>
        </nav>

        {meta && (
          <span className="hidden md:inline-flex items-center gap-2 border-l border-sl-cmd-border pl-4 text-xs font-medium text-sl-cmd-mute tabular-figures shrink-0">
            {liveDot && (
              <span
                aria-hidden="true"
                className="w-2 h-2 rounded-none bg-sl-brand-bright"
              />
            )}
            {meta}
          </span>
        )}
      </div>
    </header>
  );
}
