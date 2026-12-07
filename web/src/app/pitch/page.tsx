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
  {
    n: "01",
    title: "Capture on site",
    body: "Take a photo of a machine label, upload a PDF delivery slip, record a short voice memo, or open a 3D model.",
    highlight: false,
    out: false,
  },
  {
    n: "02",
    title: "Hide faces & private info",
    body: "Worker faces in photos are blurred automatically and personal names or phone numbers are removed before saving.",
    highlight: false,
    out: false,
  },
  {
    n: "03",
    title: "Read text, tables & voice",
    body: "SiteLens reads tilted labels, QR stickers, PDF tables, and who-said-what voice notes locally at $0 cost.",
    highlight: true,
    out: false,
  },
  {
    n: "04",
    title: "Check against office files",
    body: "Matches serial numbers and part tags directly to approved purchase orders, building sheets, and the 3D building map.",
    highlight: true,
    out: false,
  },
  {
    n: "05",
    title: "Stop if not 100% sure",
    body: "Whenever a photo has glare or two electrical panels sound alike, SiteLens pauses and asks a human instead of guessing.",
    highlight: false,
    out: false,
  },
  {
    n: "06",
    title: "Tell crew & office assistant",
    body: "Gives the field crew clear next steps, opens the 3D map, and logs a tamper-proof receipt for Amber.",
    highlight: false,
    out: true,
  },
];

const MCP_DECK_CARDS = [
  {
    tool: "verify_site_equipment",
    title: "Is this machine in the right room?",
    detail: "Reads the machine label and shows where it was spotted vs. where the official 2D drawing and 3D map say it belongs.",
  },
  {
    tool: "reconcile_gate_delivery",
    title: "Did everything ordered arrive on the truck?",
    detail: "Compares a delivery slip photo or PDF line by line against open orders and drafts a shortage report before anyone signs.",
  },
  {
    tool: "process_site_walk_audio",
    title: "Who said what during today’s walk?",
    detail: "Turns voice memos into timestamped schedule updates and pauses if two panel names (like 2A and 2B) sound ambiguous.",
  },
  {
    tool: "locate_material",
    title: "Where is this pallet sitting right now?",
    detail: "Points crews to the exact warehouse rack, shows the cross-floor route in 3D, and lists the scheduled work waiting for it.",
  },
  {
    tool: "get_zone_context",
    title: "What else is waiting in this room?",
    detail: "Shows nearby staged parts, incoming truck deliveries, and urgent schedule deadlines for any room on the job site.",
  },
  {
    tool: "resolve_human_handoff",
    title: "Save a person’s final decision safely",
    detail: "Records Confirm or Reject clicks once and blocks accidental double-clicks from changing order counts twice.",
  },
  {
    tool: "list_projects",
    title: "Switch active construction jobsites",
    detail: "Lists all indexed construction sites with zone, purchase-order, and pending human-review counts.",
  },
  {
    tool: "BIM / PDF API",
    title: "Inspect 3D BIM & engineering PDFs",
    detail: "Lets crews upload real engineering brochure PDFs or 3D building (.ifc) models directly.",
  },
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
              Amber Last-Mile Contextual Intelligence · Track 02
            </span>
            <span className="text-xs font-medium text-sl-ink tabular-figures">
              Slide {slide + 1} / {SLIDES}
            </span>
          </div>

          {/* Interactive Slide Stage on Cotton Stationery — consistent uniform height across all 9 slides */}
          <div
            key={slide}
            role="region"
            aria-roledescription="slide"
            aria-label={`Pitch slide ${slide + 1} of ${SLIDES}`}
            className="co-stock-cast min-h-[540px] sm:h-[580px] sm:overflow-y-auto p-7 sm:p-11 flex flex-col justify-center"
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
                  <span className="co-coral-stamp text-xs sm:text-sm ml-2">Field Intelligence</span>
                </div>
                <h1 className="font-display font-semibold text-4xl sm:text-5xl lg:text-[56px] tracking-[-0.03em] leading-[1.04] text-sl-ink">
                  Closing the last-mile blind spot between Amber and the physical jobsite.
                </h1>
                <p className="text-lg text-sl-secondary leading-relaxed max-w-[58ch]">
                  Kaya Amber tracks every purchase order upstream across the $100B+ data center and critical-infrastructure buildout — yet schedules still bleed on the concrete pad. SiteLens verifies what crews physically see, unload, and decide on site before rework, missing gate parts, or hidden delays lock in.
                </p>
              </section>
            )}

            {slide === 1 && (
              <section className="space-y-8">
                <div className="space-y-2">
                  <span className="text-xs font-semibold text-sl-brand">The everyday jobsite problem</span>
                  <h2 className="font-display font-semibold text-3xl sm:text-4xl text-sl-ink">
                    Hundreds of daily calls under pressure. One miss costs $50,000+ and weeks of delay.
                  </h2>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <article className="co-groove p-6 space-y-2.5 border border-sl-hairline-strong">
                    <div className="text-xs font-semibold text-sl-brand">On the mechanical floor</div>
                    <h3 className="font-display text-xl font-semibold text-sl-ink">
                      Right equipment, wrong room.
                    </h3>
                    <p className="text-sm text-sl-secondary leading-relaxed">
                      A crane lowers a 120-ton chiller onto Room 302 on Level 3. It looks identical to the Level 3 unit, so nobody checks six PDF drawings until anchors are torqued — rigging it upstairs to Level 4 Penthouse wastes weeks and $50K+.
                    </p>
                  </article>
                  <article className="co-groove p-6 space-y-2.5 border border-sl-hairline-strong">
                    <div className="text-xs font-semibold text-sl-brand">At Gate B &amp; in walkdowns</div>
                    <h3 className="font-display text-xl font-semibold text-sl-ink">
                      Signed slips hide shortages. Spoken calls get lost.
                    </h3>
                    <p className="text-sm text-sl-secondary leading-relaxed">
                      A receiving clerk signs for pallets while two lug kits are missing from PO-4422. Later, a superintendent flags a 2-day conduit slip out loud on a site walk that never reaches procurement or the schedule.
                    </p>
                  </article>
                </div>
              </section>
            )}

            {slide === 2 && (
              <section className="max-w-3xl space-y-6 py-6">
                <h2 className="font-display font-semibold text-3xl sm:text-5xl tracking-[-0.03em] leading-[1.08] text-sl-ink">
                  Office systems know the spec. Crews wear work gloves under a waiting crane.
                </h2>
                <p className="text-lg text-sl-secondary leading-relaxed max-w-[58ch]">
                  Field leads don&rsquo;t have ten minutes to dig across PO portals, submittal binders, and BIM viewers for every pallet or nameplate. Worse, naive AI apps fail silently here: when glare hides a tag, they guess a confident wrong match instead of asking a human.
                </p>
              </section>
            )}

            {slide === 3 && (
              <section className="space-y-6">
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
                <p className="text-lg text-sl-secondary leading-relaxed max-w-[58ch]">
                  One easy phone/desktop checker connected directly to our office assistant (Amber). Snap a photo, upload a PDF slip, or drop a voice memo — SiteLens hides worker faces, checks the real project files, shows the floor in 3D, and never guesses.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                  {[
                    { k: "01 Check equipment", v: "Photo label vs. order, spec & 3D floor" },
                    { k: "02 Check deliveries", v: "Photo or PDF slip vs. what is still owed" },
                    { k: "03 Read voice memos", v: "Separates speakers & pauses when unsure" },
                    { k: "04 Find & view in 3D", v: "Warehouse racks + 3D building map" },
                  ].map((b) => (
                    <div key={b.k} className="co-groove p-3.5 space-y-1">
                      <div className="text-xs font-semibold text-sl-brand">{b.k}</div>
                      <p className="text-xs text-sl-secondary leading-relaxed">{b.v}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {slide === 4 && (
              <section className="space-y-8">
                <div className="space-y-2">
                  <span className="text-xs font-semibold text-sl-brand">Simple in, clear answer out</span>
                  <h2 className="font-display font-semibold text-3xl sm:text-4xl text-sl-ink">
                    Send one site clue. Get a clear decision with proof.
                  </h2>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                  <div className="lg:col-span-5 grid grid-cols-2 gap-3">
                    {[
                      "Photo of machine tag or QR",
                      "Delivery slip (photo or PDF)",
                      "Short voice note from walk",
                      "Equipment brochure or 3D file",
                    ].map((item) => (
                      <div key={item} className="co-groove px-4 py-3 text-sm font-medium text-sl-ink">
                        {item}
                      </div>
                    ))}
                  </div>
                  <div className="lg:col-span-2 flex justify-center">
                    <ArrowRight className="w-7 h-7 text-sl-brand" strokeWidth={2} aria-hidden="true" />
                  </div>
                  <div className="lg:col-span-5 bg-sl-cmd text-white rounded-card p-6 space-y-2 shadow-[var(--cast-stock)]">
                    <div className="text-xs font-medium text-sl-brand-bright">What SiteLens replies with</div>
                    <div className="font-display text-2xl font-semibold">Clear Yes / Stop + Proof</div>
                    <p className="text-xs text-sl-cmd-mute leading-relaxed tabular-figures">
                      Exact order line + where it belongs on the 3D map + plain crew instructions + tamper-proof receipt ($0.00 offline)
                    </p>
                  </div>
                </div>
              </section>
            )}

            {slide === 5 && (
              <section className="space-y-7">
                <div className="space-y-2">
                  <span className="text-xs font-semibold text-sl-brand">How a check works behind the scenes</span>
                  <h2 className="font-display font-semibold text-3xl sm:text-4xl text-sl-ink">
                    Six simple steps from photo to safe decision.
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
              <section className="space-y-5">
                <div className="space-y-1.5">
                  <span className="text-xs font-semibold text-sl-brand">Same brain for crew &amp; AI</span>
                  <h2 className="font-display font-semibold text-3xl sm:text-4xl text-sl-ink">
                    Seven ready-to-use tools shared with Amber.
                  </h2>
                </div>
                <ul className="grid grid-cols-1 md:grid-cols-2 gap-3 items-stretch">
                  {MCP_DECK_CARDS.map((card) => (
                    <li key={card.tool} className="co-groove p-3.5 h-full flex flex-col justify-between gap-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-sm font-semibold text-sl-ink leading-snug">{card.title}</span>
                        <span className="font-mono text-[11px] font-medium text-sl-brand shrink-0">{card.tool}</span>
                      </div>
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
                    <span className="text-xs font-semibold text-sl-brand">Multi-sector field readiness</span>
                    <h2 className="font-display font-semibold text-3xl sm:text-4xl text-sl-ink">
                      Built for data centers, fabs, hospitals &amp; terminals.
                    </h2>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 tabular-figures text-xs text-sl-ink">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <ShieldAlert className="w-3.5 h-3.5 text-sl-brand" strokeWidth={1.75} aria-hidden="true" />
                      Pauses below 0.78 confidence · 62 backend + 17 UI tests
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5 text-sl-brand" strokeWidth={1.75} aria-hidden="true" />
                      100% pass on glare &amp; rotated stress captures · $0 offline
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  <figure
                    data-slot="pitch-chiller"
                    data-alt="Level 4 Penthouse cooling machine bay matched to Sheet M-401"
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
                    data-alt="Gate B delivery yard checking PO-4422 pallets"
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
              <section className="max-w-4xl space-y-6 py-2">
                <div className="flex items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className="w-4 h-4 rounded-none shrink-0"
                    style={{ backgroundColor: "var(--color-mark)" }}
                  />
                  <span className="font-display text-lg font-semibold text-sl-ink">SiteLens</span>
                </div>
                <h2 className="font-display font-semibold text-4xl sm:text-5xl tracking-[-0.03em] leading-[1.06] text-sl-ink">
                  Ready for the superintendent and Amber tomorrow morning.
                </h2>
                <p className="text-base text-sl-secondary leading-relaxed max-w-2xl">
                  Launch the live workbench on active sites, parse real submittal PDFs and IFC4 3D twins, or onboard a new project in 15 seconds to verify real equipment before a crane swings.
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs items-stretch">
                  {[
                    { k: "Zero hallucinations", v: "0% false matches across unseen glare & rotated gear" },
                    { k: "Immediate site ROI", v: "Prevents $50K+ wrong-floor rework & gate shortages" },
                    { k: "Privacy & audit", v: "Blurs worker faces, scrubs PII, logs SHA-256 receipts" },
                    { k: "Runs anywhere", v: "$0.00 offline stack on Windows, Mac, Linux, & Docker" },
                  ].map((c) => (
                    <div key={c.k} className="co-groove p-3.5 h-full flex flex-col justify-between space-y-1">
                      <div className="font-semibold text-sl-brand">{c.k}</div>
                      <div className="text-sl-secondary leading-relaxed">{c.v}</div>
                    </div>
                  ))}
                </div>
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
                    Read walkthrough &amp; docs
                  </Link>
                </div>
              </section>
            )}
          </div>

          {/* Deck Footer Navigation */}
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
                            ? "w-6 bg-sl-brand"
                            : "w-2.5 bg-sl-border-strong group-hover:bg-sl-ink"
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
