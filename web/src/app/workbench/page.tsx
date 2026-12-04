"use client";

import React from "react";
import Link from "next/link";
import { NavBar } from "@/components/ui/nav";
import { SiteLensWorkbench } from "@/components/SiteLensWorkbench";

const NAV_ITEMS = [
  { label: "Workflows", href: "/#specification" },
  { label: "Guarantees", href: "/#architecture" },
  { label: "Docs", href: "/docs" },
  { label: "Pitch", href: "/pitch" },
  { label: "FAQ", href: "/#faq" },
];

export default function WorkbenchPage() {
  return (
    <div className="min-h-screen bg-sl-canvas text-sl-ink flex flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[var(--z-toast)] co-btn-ink px-4 py-2 text-xs font-medium"
      >
        Skip to main content
      </a>

      <NavBar activePath="/workbench" items={NAV_ITEMS} />

      <main id="main-content" className="flex-1 min-w-0 py-10 sm:py-14">
        <div className="max-w-[1312px] mx-auto px-4 sm:px-8 space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-sl-hairline-strong pb-5">
            <div className="space-y-1.5">
              <h1 className="font-display font-semibold text-3xl sm:text-4xl tracking-[-0.03em] leading-[1.08] text-sl-ink">
                Live field workbench
              </h1>
              <p className="text-sm sm:text-base text-sl-secondary leading-relaxed max-w-[54ch]">
                Run real inspections against indexed POs, CAD drawings, and Amber human handoffs.
              </p>
            </div>
            <Link
              href="/docs"
              className="inline-flex items-center justify-center min-h-[40px] px-4 py-2 co-btn-card text-xs font-medium whitespace-nowrap"
            >
              Read user &amp; MCP docs
            </Link>
          </div>

          <SiteLensWorkbench />
        </div>
      </main>

      <footer className="border-t border-sl-hairline bg-sl-recessed text-sl-secondary py-10 px-4 sm:px-8">
        <div className="max-w-[1312px] mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-6 text-xs">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="w-2.5 h-2.5 rounded-none shrink-0"
              style={{ backgroundColor: "var(--color-mark)" }}
            />
            <span className="font-display text-sm font-semibold text-sl-ink">SiteLens</span>
            <span className="text-sl-mute">Kaya AI Grand Challenge Track 02</span>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <Link href="/" className="min-h-[32px] inline-flex items-center hover:text-sl-ink hover:underline whitespace-nowrap transition-colors">
              Overview
            </Link>
            <Link href="/docs" className="min-h-[32px] inline-flex items-center hover:text-sl-ink hover:underline whitespace-nowrap transition-colors">
              Docs
            </Link>
            <Link href="/pitch" className="min-h-[32px] inline-flex items-center hover:text-sl-ink hover:underline whitespace-nowrap transition-colors">
              Pitch
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
