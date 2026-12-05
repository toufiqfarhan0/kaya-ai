"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, ArrowUpRight, CheckCircle2, ShieldAlert } from "lucide-react";
import { NavBar } from "@/components/ui/nav";

const SLIDES = 9;

const NAV_ITEMS = [
  { label: "Workflows", href: "/#specification" },
  { label: "Guarantees", href: "/#architecture" },
  { label: "Docs", href: "/docs" },
  { label: "Pitch", href: "/pitch" },
  { label: "FAQ", href: "/#faq" },
];

const PIPELINE_BEATS = [
  { n: "01", title: "Field capture", body: "Phone camera, packing slip photo, or site-walk audio uploaded to SiteLens.", highlight: false, out: false },
  { n: "02", title: "Privacy firewall", body: "OpenCV blurs faces locally and scrubs PII to role IDs (SUPT-01).", highlight: false, out: false },
  { n: "03", title: "Dual extractor", body: "RapidOCR v4 + optional Gemini Flash Lite read tags, quantities, and notes.", highlight: true, out: false },
  { n: "04", title: "SQLite truth linker", body: "Deterministic check against project POs, CAD zones, and submittals.", highlight: true, out: false },
  { n: "05", title: "0.78 confidence gate", body: "Low-confidence matches halt cleanly as AMBIGUOUS_HANDOFF for humans.", highlight: false, out: false },
  { n: "06", title: "Amber MCP receipt", body: "Returns schema-verified JSON, SVG sheet pins, and SHA-256 hash.", highlight: false, out: true },
];

const MCP_DECK_CARDS = [
  { tool: "verify_site_equipment", detail: "Pins observed room vs. specified CAD sheet (M-301 vs. M-401) to catch wrong-floor bolts." },
  { tool: "reconcile_gate_delivery", detail: "Compares delivered line counts against open POs and prepares OS&D hold notices." },
  { tool: "process_site_walk_audio", detail: "Extracts [mm:ss] schedule deltas and flags ambiguous assets (LP-2A vs. LP-2B)." },
  { tool: "locate_material", detail: "Returns exact rack bay staging coordinates, install sheet, and linked schedule activity." },
  { tool: "get_zone_context", detail: "Surfaces staged gear, expected POs, schedule float, and nearby sheet zones for any bay." },
  { tool: "resolve_human_handoff", detail: "Commits human confirm or reject decisions with unique idempotency_key protection." },
  { tool: "list_projects", detail: "Exposes indexed construction sites, PO counts, CAD zone totals, and open handoffs." },
];

export default function PitchPage() {
  const [slide, setSlide] = useState(0);

  const go = useCallback((next: number) => {
    setSlide(Math.max(0, Math.min(SLIDES - 1, next)));
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLElement &&
        ["INPUT", "TEXTAREA", "SELECT", "BUTTON", "A"].includes(e.target.tagName)
      ) {
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      }
      if (e.key === "ArrowRight" || e.key === " ") {
        e.preventDefault();
        setSlide((prev) => Math.min(SLIDES - 1, prev + 1));
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setSlide((prev) => Math.max(0, prev - 1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="min-h-screen bg-sl-canvas text-sl-ink flex flex-col">
      {/* Shared SVG filter for Coral pressed stamp texture */}
      <svg aria-hidden="true" className="sr-only" width="0" height="0">
        <defs>
          <filter id="pitch-coral-press" x="-5%" y="-5%" width="110%" height="110%">
            <feTurbulence type="fractalNoise" baseFrequency="0.65" numOctaves="2" seed="7" result="noise" />
            <feColorMatrix
              in="noise"
              type="matrix"
              values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 0.25 0.78"
              result="alphaNoise"
            />
            <feComposite in="SourceGraphic" in2="alphaNoise" operator="in" />
          </filter>
        </defs>
      </svg>

      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[var(--z-toast)] co-btn-ink px-4 py-2 text-xs font-medium"
      >
        Skip to main content
      </a>

      <NavBar activePath="/pitch" items={NAV_ITEMS} />

      <main id="main-content" className="flex-1 co-desk flex flex-col justify-between py-10 sm:py-14 px-4 sm:px-8">
        <div className="max-w-[1200px] w-full mx-auto space-y-6">
          <div className="sr-only" aria-live="polite">
            Slide {slide + 1} of {SLIDES}
          </div>
          {/* Deck Header Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-medium text-sl-mute tabular-figures">
              Kaya AI Grand Challenge Track 02 / Contextual Intelligence
            </span>
            <span className="text-xs font-medium text-sl-ink tabular-figures">
              Slide {slide + 1} / {SLIDES}
            </span>
          </div>

          {/* Interactive Slide Stage on Cotton Stationery */}
          <div
            key={slide}
            role="region"
            aria-roledescription="slide"
            aria-label={`Pitch slide ${slide + 1} of ${SLIDES}`}
            className="co-stock-cast min-h-[460px] sm:min-h-[520px] p-7 sm:p-12 flex flex-col justify-center"
          >
            {slide === 0 && (
              <section className="max-w-3xl space-y-6">
                <div className="flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="w-4 h-4 rounded-none shrink-0"
                    style={{ backgroundColor: "var(--color-mark)" }}
                  />
                  <span className="font-display text-2xl sm:text-3xl font-semibold text-sl-ink">
                    SiteLens
                  </span>
                  <span className="co-coral-stamp text-xs sm:text-sm ml-2">Track 02</span>
                </div>
                <h1 className="font-display font-semibold text-4xl sm:text-5xl lg:text-[58px] tracking-[-0.03em] leading-[1.04] text-sl-ink">
                  Amber&rsquo;s physical eyes and ears on site.
                </h1>
                <p className="text-lg text-sl-secondary leading-relaxed max-w-[50ch]">
                  Catch wrong-floor placements, gate shortages, and unlogged field actions.
                </p>
              </section>
            )}

            {slide === 1 && (
              <section className="space-y-8">
                <div className="space-y-2">
                  <span className="text-xs font-semibold text-sl-brand">The physical gap</span>
                  <h2 className="font-display font-semibold text-3xl sm:text-4xl text-sl-ink">
                    One unverified lift costs weeks and $50K+.
                  </h2>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <article className="co-groove p-6 space-y-2.5 border border-sl-hairline-strong">
                    <div className="text-xs font-semibold text-sl-brand">In the plant room</div>
                    <h3 className="font-display text-xl font-semibold text-sl-ink">
                      Right chiller, wrong floor.
                    </h3>
                    <p className="text-sm text-sl-secondary leading-relaxed">
                      A crane lands 4-ton Chiller CH-4B inside Level 3 Room 302. PO-4419 Line 3 and Sheet M-401 call for Level 4 Penthouse. Bolting before verification wastes $50K+ and slips the critical path 5 days.
                    </p>
                  </article>
                  <article className="co-groove p-6 space-y-2.5 border border-sl-hairline-strong">
                    <div className="text-xs font-semibold text-sl-brand">At the receiving gate</div>
                    <h3 className="font-display text-xl font-semibold text-sl-ink">
                      Signed BOLs hide short shipments.
                    </h3>
                    <p className="text-sm text-sl-secondary leading-relaxed">
                      Drivers unload at Gate B while 2 of 6 400A Neutral Lug Kits stay missing on PO-4422, and walkdown voice decisions on LP-2A vs. LP-2B never reach Amber&rsquo;s schedule log.
                    </p>
                  </article>
                </div>
              </section>
            )}

            {slide === 2 && (
              <section className="max-w-3xl space-y-6 py-6">
                <h2 className="font-display font-semibold text-3xl sm:text-5xl tracking-[-0.03em] leading-[1.08] text-sl-ink">
                  Amber holds every purchase order, submittal, and CAD sheet, yet cannot see the job site.
                </h2>
                <p className="text-lg text-sl-secondary leading-relaxed max-w-[54ch]">
                  Superintendents wear muddy gloves and decide in thirty seconds. Generic vision wrappers guess instead of escalating when glare hides a nameplate.
                </p>
              </section>
            )}

            {slide === 3 && (
              <section className="max-w-3xl space-y-6">
                <p className="text-base font-medium text-sl-secondary">That&rsquo;s why we built</p>
                <div className="flex items-center gap-4">
                  <span
                    aria-hidden="true"
                    className="w-7 h-7 rounded-none shrink-0"
                    style={{ backgroundColor: "var(--color-mark)" }}
                  />
                  <h2 className="font-display font-semibold text-5xl sm:text-6xl tracking-[-0.04em] text-sl-ink">
                    SiteLens
                  </h2>
                </div>
                <p className="text-xl text-sl-secondary leading-relaxed max-w-[48ch]">
                  One daylight field cockpit and seven typed MCP tools grounded exclusively in active project SQLite truth.
                </p>
              </section>
            )}

            {slide === 4 && (
              <section className="space-y-8">
                <div className="space-y-2">
                  <span className="text-xs font-semibold text-sl-brand">One grounded interface</span>
                  <h2 className="font-display font-semibold text-3xl sm:text-4xl text-sl-ink">
                    Snap a capture. Receive a cited verdict.
                  </h2>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                  <div className="lg:col-span-5 grid grid-cols-2 gap-3">
                    {["Nameplate photo", "Gate packing slip", "Walkdown audio", "Asset tag query"].map((item) => (
                      <div key={item} className="co-groove px-4 py-3 text-sm font-medium text-sl-ink">
                        {item}
                      </div>
                    ))}
                  </div>
                  <div className="lg:col-span-2 flex justify-center">
                    <ArrowRight className="w-7 h-7 text-sl-brand" strokeWidth={2} aria-hidden="true" />
                  </div>
                  <div className="lg:col-span-5 bg-sl-cmd text-white rounded-card p-6 space-y-2 shadow-[var(--cast-stock)]">
                    <div className="text-xs font-medium text-sl-brand-bright">Signed contract output</div>
                    <div className="font-display text-2xl font-semibold">SiteLensResponse</div>
                    <p className="text-xs text-sl-cmd-mute tabular-figures">
                      verdict + PO citations + SVG pins + sha256 evidence_hash
                    </p>
                  </div>
                </div>
              </section>
            )}

            {slide === 5 && (
              <section className="space-y-7">
                <div className="space-y-2">
                  <span className="text-xs font-semibold text-sl-brand">Deterministic architecture</span>
                  <h2 className="font-display font-semibold text-3xl sm:text-4xl text-sl-ink">
                    Six stages from site capture to audit trail.
                  </h2>
                </div>
                <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {PIPELINE_BEATS.map((step) => (
                    <li
                      key={step.n}
                      className={`rounded-card p-4 border space-y-1.5 ${
                        step.out
                          ? "bg-sl-cmd text-white border-sl-cmd"
                          : step.highlight
                            ? "bg-sl-brand-tint border-sl-brand/35 text-sl-ink"
                            : "bg-sl-recessed border-sl-hairline-strong text-sl-ink"
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs tabular-figures">
                        <span
                          className={
                            step.out
                              ? "text-sl-brand-bright font-semibold"
                              : step.highlight
                                ? "text-sl-brand-hover font-semibold"
                                : "text-sl-brand font-semibold"
                          }
                        >
                          {step.n}
                        </span>
                      </div>
                      <div className="font-semibold text-sm">{step.title}</div>
                      <p className={`text-xs leading-relaxed ${step.out ? "text-sl-cmd-mute" : "text-sl-secondary"}`}>
                        {step.body}
                      </p>
                    </li>
                  ))}
                </ol>
              </section>
            )}

            {slide === 6 && (
              <section className="space-y-7">
                <div className="space-y-2">
                  <span className="text-xs font-semibold text-sl-brand">MCP server parity</span>
                  <h2 className="font-display font-semibold text-3xl sm:text-4xl text-sl-ink">
                    Seven callable tools shared with Amber.
                  </h2>
                </div>
                <ul className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {MCP_DECK_CARDS.map((card) => (
                    <li key={card.tool} className="co-groove p-4 space-y-1">
                      <div className="font-mono text-xs font-semibold text-sl-brand">{card.tool}</div>
                      <p className="text-xs text-sl-secondary leading-relaxed">{card.detail}</p>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {slide === 7 && (
              <section className="space-y-6">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div className="space-y-1">
                    <span className="text-xs font-semibold text-sl-brand">Project Horizon proof</span>
                    <h2 className="font-display font-semibold text-3xl sm:text-4xl text-sl-ink">
                      Grounded visual evidence &amp; guardrails.
                    </h2>
                  </div>
                  <div className="flex items-center gap-4 tabular-figures text-xs text-sl-ink">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <ShieldAlert className="w-3.5 h-3.5 text-sl-brand" strokeWidth={1.75} aria-hidden="true" />
                      0.78 hold gate
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5 text-sl-brand" strokeWidth={1.75} aria-hidden="true" />
                      $0.00 local / $0.00015 hybrid
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  <figure
                    data-slot="pitch-chiller"
                    data-alt="Level 4 Penthouse mechanical bay verified against Sheet M-401"
                    className="aspect-[16/9] w-full rounded-card overflow-hidden shadow-[var(--edge-stock),var(--cast-stock)]"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/images/chiller-bay-warm.jpg"
                      alt="Level 4 mechanical penthouse chiller bay"
                      width={1376}
                      height={768}
                      className="w-full h-full object-cover"
                    />
                  </figure>
                  <figure
                    data-slot="pitch-gate"
                    data-alt="Gate B receiving yard verifying PO-4422 deliveries"
                    className="aspect-[16/9] w-full rounded-card overflow-hidden shadow-[var(--edge-stock),var(--cast-stock)]"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/images/gate-receiving-daylight.jpg"
                      alt="Gate B receiving bay electrical conduit racks"
                      width={1200}
                      height={896}
                      className="w-full h-full object-cover"
                    />
                  </figure>
                </div>
              </section>
            )}

            {slide === 8 && (
              <section className="max-w-2xl space-y-6 py-4">
                <div className="flex items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className="w-4 h-4 rounded-none shrink-0"
                    style={{ backgroundColor: "var(--color-mark)" }}
                  />
                  <span className="font-display text-lg font-semibold text-sl-ink">SiteLens</span>
                </div>
                <h2 className="font-display font-semibold text-4xl sm:text-5xl tracking-[-0.03em] leading-[1.06] text-sl-ink">
                  Never bolt a chiller on the wrong floor.
                </h2>
                <p className="text-base text-sl-secondary leading-relaxed">
                  Try all six Project Horizon live samples interactively, or quick-add your own job site to test real camera or Google-searched nameplate photos end to end.
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <Link
                    href="/workbench"
                    className="inline-flex items-center gap-2 min-h-[48px] px-6 py-3 co-btn-ink text-sm font-medium whitespace-nowrap"
                  >
                    Try live workbench
                    <ArrowUpRight className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  </Link>
                  <Link
                    href="/docs"
                    className="inline-flex items-center gap-2 min-h-[48px] px-5 py-3 co-btn-card text-sm font-medium whitespace-nowrap"
                  >
                    Read user guide
                  </Link>
                </div>
              </section>
            )}
          </div>

          {/* Demo.studio-style Deck Footer Navigation */}
          <nav aria-label="Slide controls" className="flex flex-wrap items-center justify-between gap-4 pt-2">
            <button
              type="button"
              disabled={slide === 0}
              onClick={() => go(slide - 1)}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 co-btn-card text-sm font-medium disabled:opacity-45"
            >
              <ArrowLeft className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              Back
            </button>

            <ol className="flex items-center gap-1" aria-label="Slides">
              {Array.from({ length: SLIDES }, (_, n) => {
                const active = n === slide;
                return (
                  <li key={n}>
                    <button
                      type="button"
                      aria-label={`Slide ${n + 1}`}
                      aria-current={active ? "step" : undefined}
                      onClick={() => go(n)}
                      className="min-w-[24px] min-h-[24px] px-1 flex items-center justify-center group"
                    >
                      <span
                        aria-hidden="true"
                        className={`h-2.5 rounded-none transition-colors duration-150 ${
                          active
                            ? "w-7 bg-sl-brand"
                            : "w-2.5 bg-sl-hairline-strong group-hover:bg-sl-ink"
                        }`}
                      />
                    </button>
                  </li>
                );
              })}
            </ol>

            <button
              type="button"
              disabled={slide === SLIDES - 1}
              onClick={() => go(slide + 1)}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 co-btn-ink text-sm font-medium disabled:opacity-45"
            >
              Continue
              <ArrowRight className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </nav>
        </div>
      </main>
    </div>
  );
}
