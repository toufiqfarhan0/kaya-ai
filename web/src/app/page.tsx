"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronDown,
  Pause,
  Play,
} from "lucide-react";
import { NavBar } from "@/components/ui/nav";

const WORKFLOW_ROWS = [
  {
    tool: "verify_site_equipment",
    title: "Spatial equipment verification",
    summary:
      "Snap a nameplate and room placard. SiteLens checks serials, voltage, and CAD pins before rigging bolts.",
    actionLabel: "Run CH-4B floor check",
    scenarioId: "ch4b_wrong_floor",
  },
  {
    tool: "reconcile_gate_delivery",
    title: "Gate BOL packing-slip reconciliation",
    summary:
      "Compare packing slips against open POs before sign-off. Shortages trigger an auditable OS&D hold.",
    actionLabel: "Run PO-4422 gate slip",
    scenarioId: "po4422_short_delivery",
  },
  {
    tool: "process_site_walk_audio",
    title: "Privacy-safe site-walk action ledger",
    summary:
      "Convert walkdown audio memos into timestamped schedule updates. When wording matches two panelboards, SiteLens halts cleanly until human confirmation.",
    actionLabel: "Run Level 2 walkdown",
    scenarioId: "sitewalk_audio",
  },
];

const PIPELINE_STAGES = [
  {
    code: "01",
    title: "Physical Field Capture",
    detail: "Nameplates, packing slips, and walkdown WAV audio captured via web upload or API.",
    invariant: "multipart/form-data / exif strip / MIME & magic-byte validation",
  },
  {
    code: "02",
    title: "Local Privacy Firewall",
    detail: "OpenCV blurs faces locally while regex scrubbing removes worker names before inference.",
    invariant: "faces_blurred >= 0 / pii_redacted: true / person_tracking_disabled: true",
  },
  {
    code: "03",
    title: "Deterministic Truth Linker",
    detail: "Matches SQLite POs, submittals, and CAD zones. Halts below 78% confidence.",
    invariant: "confidence < 0.78 -> AMBIGUOUS_HANDOFF / unlisted tag -> UNMATCHED_FLAG",
  },
  {
    code: "04",
    title: "Amber MCP & SHA-256",
    detail: "Returns cited verdicts, idempotent handoffs, and immutable audit hashes.",
    invariant: "SiteLensResponse JSON / stdio or streamable-http / sha256 evidence_hash",
  },
];

const SPEC_RULES = [
  {
    parameter: "Zero-guess threshold",
    value: "confidence < 0.78",
    behavior: "Stops at AMBIGUOUS_HANDOFF and returns ranked candidates for human approval.",
  },
  {
    parameter: "Unknown identifier policy",
    value: "NO_MATCH -> UNMATCHED_FLAG",
    behavior: "Unlisted tags stop cleanly instead of matching a lookalike purchase order.",
  },
  {
    parameter: "Idempotent write lock",
    value: "idempotency_key UNIQUE",
    behavior: "Repeated sign-off requests return the identical saved audit receipt.",
  },
  {
    parameter: "Privacy guardrail",
    value: "OpenCV blur + role IDs",
    behavior: "Blurs worker faces locally and replaces personal identifiers before inference.",
  },
  {
    parameter: "Amber MCP parity",
    value: "stdio / streamable-http",
    behavior: "All six MCP tools share the same SQLite service and SiteLensResponse schema.",
  },
];

const FAQ_ITEMS = [
  {
    q: "How does SiteLens prevent hallucinated purchase orders or equipment tags?",
    a: "Entity linking searches only the active project's SQLite POs, submittals, and zones. When confidence drops below 78%, items tie, or tags miss, SiteLens asks a human. It never guesses.",
  },
  {
    q: "What works offline in local mode versus hybrid mode?",
    a: "In local mode, nameplate and packing-slip photos execute locally via RapidOCR and deterministic rules at $0.00 cost, while site-walk memos read .segments.json transcripts. Hybrid mode enables Gemini Flash Lite multimodal vision and raw WAV transcription when GEMINI_API_KEY is configured.",
  },
  {
    q: "How is worker privacy enforced on site captures?",
    a: "PrivacySanitizer runs local OpenCV face blurring before persistence or VLM inference and replaces personal names, emails, and phone numbers in transcripts with synthetic role IDs.",
  },
  {
    q: "How does Kaya Amber connect over MCP?",
    a: "SiteLens exposes list_projects, verify_site_equipment, reconcile_gate_delivery, process_site_walk_audio, locate_material, and resolve_human_handoff over MCP stdio and streamable-http using the identical SiteLensResponse JSON envelope and SHA-256 hash.",
  },
  {
    q: "What happens when a chiller lands on the wrong floor?",
    a: "SiteLens pins the observed room and specified CAD sheet side by side. It halts bolting and cites the PO line.",
  },
  {
    q: "How does gate receiving catch short or over-shipped deliveries?",
    a: "Packing-slip quantities compare against remaining open PO counts line by line. Any shortage drafts an OS&D claim before BOL sign-off.",
  },
  {
    q: "Can field teams import their own POs, zones, and warehouse racks?",
    a: "Yes. Open Registry, choose Import project, and submit a JSON bundle. All six MCP tools query the imported project immediately.",
  },
  {
    q: "Can a resolved human handoff be accidentally submitted twice?",
    a: "No. Each confirmation commits with a unique idempotency key in SQLite. Duplicate clicks return the original receipt without duplicating writes.",
  },
];

function SpatialTraceSchematic() {
  return (
    <div className="space-y-3">
      <svg
        viewBox="0 0 480 132"
        className="w-full h-auto block"
        role="img"
        aria-label="Architectural spatial mismatch diagram comparing Sheet M-301 Level 3 against Sheet M-401 Level 4"
      >
        {/* Sheet M-301 (Observed) */}
        <rect
          x="6"
          y="6"
          width="196"
          height="120"
          rx="6"
          fill="var(--color-paper-2)"
          stroke="var(--color-paid)"
          strokeWidth="1.5"
        />
        <text
          x="16"
          y="25"
          fill="var(--color-paid)"
          fontSize="11"
          fontWeight="600"
        >
          Sheet M-301 / Level 3
        </text>
        <rect
          x="20"
          y="36"
          width="168"
          height="74"
          rx="4"
          fill="var(--color-cotton)"
          stroke="var(--color-rule)"
          strokeDasharray="3 3"
          strokeWidth="1"
        />
        <line x1="88" y1="36" x2="88" y2="110" stroke="var(--color-rule)" strokeWidth="1" />
        <line x1="20" y1="74" x2="188" y2="74" stroke="var(--color-rule)" strokeWidth="1" />
        <text x="26" y="49" fill="var(--color-muted)" fontSize="11">
          Grid B3 / L3-PLANT-302
        </text>
        <circle cx="68" cy="82" r="8" fill="var(--color-paid)" fillOpacity="0.16" stroke="var(--color-paid)" strokeWidth="1.2" />
        <circle cx="68" cy="82" r="3" fill="var(--color-paid)" />
        <rect x="84" y="71" width="96" height="22" rx="4" fill="var(--color-paid)" />
        <text
          x="132"
          y="85.5"
          textAnchor="middle"
          fill="var(--color-cotton)"
          fontSize="11"
          fontWeight="600"
        >
          CH-4B found
        </text>

        {/* Elevation Delta Vector */}
        <path
          d="M 206 66 L 274 66"
          stroke="var(--color-ink)"
          strokeWidth="1.5"
          strokeDasharray="4 3"
        />
        <polygon points="272,61 280,66 272,71" fill="var(--color-ink)" />
        <rect
          x="209"
          y="39"
          width="62"
          height="20"
          rx="4"
          fill="var(--color-cotton)"
          stroke="var(--color-rule-2)"
          strokeWidth="1"
        />
        <text
          x="240"
          y="53"
          textAnchor="middle"
          fill="var(--color-ink)"
          fontSize="11"
          fontWeight="500"
        >
          +1 floor
        </text>

        {/* Sheet M-401 (Specified) */}
        <rect
          x="284"
          y="6"
          width="190"
          height="120"
          rx="6"
          fill="var(--color-paper-2)"
          stroke="var(--color-ink-2)"
          strokeWidth="1.2"
        />
        <text
          x="294"
          y="25"
          fill="var(--color-ink)"
          fontSize="11"
          fontWeight="600"
        >
          Sheet M-401 / Level 4
        </text>
        <rect
          x="298"
          y="36"
          width="162"
          height="74"
          rx="4"
          fill="var(--color-cotton)"
          stroke="var(--color-rule)"
          strokeDasharray="3 3"
          strokeWidth="1"
        />
        <line x1="398" y1="36" x2="398" y2="110" stroke="var(--color-rule)" strokeWidth="1" />
        <line x1="298" y1="68" x2="460" y2="68" stroke="var(--color-rule)" strokeWidth="1" />
        <text x="304" y="49" fill="var(--color-muted)" fontSize="11">
          Grid C4 / L4-PENTHOUSE-N
        </text>
        <circle
          cx="412"
          cy="76"
          r="8"
          fill="var(--color-paper-3)"
          stroke="var(--color-ink)"
          strokeWidth="1.2"
          strokeDasharray="3 2"
        />
        <circle cx="412" cy="76" r="3" fill="var(--color-ink)" />
        <rect
          x="304"
          y="68"
          width="86"
          height="22"
          rx="4"
          fill="var(--color-board)"
        />
        <text
          x="347"
          y="82.5"
          textAnchor="middle"
          fill="var(--color-board-type)"
          fontSize="11"
          fontWeight="500"
        >
          Specified
        </text>
      </svg>

      {/* Side-by-side spatial delta strip */}
      <dl className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-sl-hairline-strong border-t border-sl-hairline-strong pt-2.5 text-xs">
        <div className="py-1 sm:pr-3 space-y-0.5">
          <dt className="text-xs text-sl-mute">Observed on site</dt>
          <dd className="font-medium text-sl-brand tabular-figures">
            L3-PLANT-302 / M-301 B3
          </dd>
        </div>
        <div className="py-1 sm:pl-3 space-y-0.5">
          <dt className="text-xs text-sl-mute">Specified on drawing</dt>
          <dd className="font-medium text-sl-ink tabular-figures">
            L4-PENTHOUSE-N / M-401 C4
          </dd>
        </div>
      </dl>
    </div>
  );
}

export default function SiteLensLandingPage() {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [activeStageIdx, setActiveStageIdx] = useState<number>(2);
  const [previewPaused, setPreviewPaused] = useState(false);
  const [mediaFormat, setMediaFormat] = useState<"video" | "gif">("video");
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const shouldReduceMotion = useReducedMotion();

  function togglePreviewPlayback() {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play();
      setPreviewPaused(false);
    } else {
      el.pause();
      setPreviewPaused(true);
    }
  }

  const activeStage = PIPELINE_STAGES[activeStageIdx] ?? PIPELINE_STAGES[0];

  return (
    <div className="min-h-screen bg-sl-canvas text-sl-ink flex flex-col">
      {/* Shared SVG filter for Coral pressed stamp texture */}
      <svg aria-hidden="true" className="sr-only" width="0" height="0">
        <defs>
          <filter id="coral-press" x="-5%" y="-5%" width="110%" height="110%">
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

      <NavBar
        activePath="/"
        items={[
          { label: "Workflows", href: "/#specification" },
          { label: "Guarantees", href: "/#architecture" },
          { label: "Docs", href: "/docs" },
          { label: "Pitch", href: "/pitch" },
          { label: "FAQ", href: "/#faq" },
        ]}
      />

      <main id="main-content" className="flex-1 min-w-0">
        {/* Coral Felt Desk Hero: sunlit from left, cotton stationery specimen with pressed coral stamp */}
        <section className="co-desk border-b border-sl-hairline min-h-[min(86dvh,760px)] flex items-center">
          <div className="max-w-[1312px] w-full mx-auto px-4 sm:px-8 pt-12 pb-16 lg:py-20">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
              {/* Left: General Sans display headline + letterpress controls */}
              <div className="lg:col-span-5 min-w-0 space-y-6">
                <h1 className="font-display font-semibold text-4xl sm:text-5xl lg:text-[62px] tracking-[-0.03em] leading-[1.03] text-sl-ink text-balance break-words">
                  <span className="block">Verify sites.</span>
                  <span className="block">Match specs.</span>
                  <span className="block">Stop rework.</span>
                </h1>

                <p className="text-[17px] text-sl-secondary leading-[1.6] max-w-[42ch]">
                  Catch wrong-floor gear, short deliveries, and verbal skips before crews bolt.
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <Link
                    href="/workbench"
                    className="inline-flex items-center justify-center gap-2 min-h-[48px] px-7 py-3 co-btn-ink text-sm font-medium whitespace-nowrap"
                  >
                    Run live inspection
                  </Link>
                  <a
                    href="#workbench"
                    className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 co-btn-card text-sm font-medium whitespace-nowrap"
                  >
                    Watch preview
                    <ArrowUpRight className="w-4 h-4 text-sl-brand" strokeWidth={1.75} aria-hidden="true" />
                  </a>
                </div>
              </div>

              {/* Right: Physical Cotton Stationery Inspection Sheet + Pressed Coral Stamp */}
              <div className="lg:col-span-7 min-w-0">
                <div className="co-stock-cast p-6 sm:p-8 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="text-xs font-medium text-sl-mute tabular-figures">
                        Inspection sheet PO-4419 / Line 3
                      </div>
                      <div className="text-sm font-semibold text-sl-ink">
                        Project Horizon, Chiller CH-4B
                      </div>
                    </div>
                    <span className="co-coral-stamp text-base sm:text-lg">
                      <span className="sr-only">Status: </span>Wrong floor
                    </span>
                  </div>

                  <SpatialTraceSchematic />

                  <dl className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-sl-hairline-strong border-t border-b border-sl-hairline-strong">
                    <div className="px-0 sm:px-3.5 py-2.5 space-y-0.5 sm:first:pl-0">
                      <dt className="text-xs text-sl-mute">Rework blocked</dt>
                      <dd className="text-lg font-semibold text-sl-ink tabular-figures">
                        $50K+
                      </dd>
                    </div>
                    <div className="px-0 sm:px-3.5 py-2.5 space-y-0.5">
                      <dt className="text-xs text-sl-mute">Local / hybrid</dt>
                      <dd className="text-base sm:text-lg font-semibold text-sl-ink tabular-figures whitespace-nowrap">
                        $0.00 / $0.00014
                      </dd>
                    </div>
                    <div className="px-0 sm:px-3.5 py-2.5 space-y-0.5 sm:last:pr-0">
                      <dt className="text-xs text-sl-mute">Auto-hold gate</dt>
                      <dd className="text-lg font-semibold text-sl-brand tabular-figures">
                        &lt; 0.78
                      </dd>
                    </div>
                  </dl>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <span className="text-xs text-sl-mute tabular-figures">
                      RapidOCR v4 / OpenCV blur / SHA-256
                    </span>
                    <Link
                      href="/workbench?scenario=ch4b_wrong_floor"
                      className="inline-flex items-center gap-1.5 min-h-[38px] px-4 py-1.5 co-btn-card text-xs font-medium text-sl-ink whitespace-nowrap"
                    >
                      Inspect CH-4B proof
                      <ArrowDownRight className="w-3.5 h-3.5 text-sl-brand" strokeWidth={1.75} aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Recorded Animated Workbench Walkthrough Preview */}
        <section
          id="workbench"
          aria-label="SiteLens live workbench walkthrough"
          className="scroll-mt-20 max-w-[1312px] mx-auto px-4 sm:px-8 pt-12 sm:pt-16 pb-20 sm:pb-24 space-y-6"
        >
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-2 max-w-[52ch]">
              <h2 className="font-display font-semibold text-3xl sm:text-[42px] tracking-[-0.03em] leading-[1.06] text-sl-ink">
                Live field workbench
              </h2>
              <p className="text-base text-sl-secondary leading-relaxed">
                Recorded end-to-end walkthrough of CH-4B floorplan holds, PO-4422 gate shortages, and Amber handoffs.
              </p>
            </div>

            <Link
              href="/workbench"
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 co-btn-ink text-sm font-medium whitespace-nowrap"
            >
              Open interactive benchmark
              <ArrowUpRight className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </Link>
          </div>

          <figure className="co-stock-cast overflow-hidden">
            <div className="border-b border-sl-hairline-strong bg-sl-recessed px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs text-sl-secondary tabular-figures">
                <span
                  aria-hidden="true"
                  className="w-2.5 h-2.5 rounded-none shrink-0"
                  style={{ backgroundColor: "var(--color-mark)" }}
                />
                <span className="font-medium text-sl-ink">Walkthrough capture</span>
                <span className="text-sl-mute">PROJ-HORIZON-DC1 / CH-4B → PO-4422 → LP-2A</span>
              </div>

              <div className="flex items-center gap-2">
                <div
                  role="group"
                  aria-label="Preview format"
                  className="inline-flex rounded-input border border-sl-hairline-strong bg-sl-surface p-0.5 text-xs"
                >
                  <button
                    type="button"
                    aria-pressed={mediaFormat === "video"}
                    onClick={() => setMediaFormat("video")}
                    className={`px-2.5 py-1 rounded-inner font-medium transition-colors ${
                      mediaFormat === "video"
                        ? "bg-sl-cmd text-white"
                        : "text-sl-secondary hover:text-sl-ink"
                    }`}
                  >
                    MP4
                  </button>
                  <button
                    type="button"
                    aria-pressed={mediaFormat === "gif"}
                    onClick={() => setMediaFormat("gif")}
                    className={`px-2.5 py-1 rounded-inner font-medium transition-colors ${
                      mediaFormat === "gif"
                        ? "bg-sl-cmd text-white"
                        : "text-sl-secondary hover:text-sl-ink"
                    }`}
                  >
                    GIF
                  </button>
                </div>

                {mediaFormat === "video" && (
                  <button
                    type="button"
                    onClick={togglePreviewPlayback}
                    className="inline-flex items-center gap-1.5 min-h-[32px] px-3 py-1 co-btn-card text-xs font-medium text-sl-ink whitespace-nowrap"
                  >
                    {previewPaused ? (
                      <>
                        <Play className="w-3.5 h-3.5 text-sl-brand" strokeWidth={1.75} aria-hidden="true" />
                        Play
                      </>
                    ) : (
                      <>
                        <Pause className="w-3.5 h-3.5 text-sl-brand" strokeWidth={1.75} aria-hidden="true" />
                        Pause
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            <div className="bg-sl-plate">
              {mediaFormat === "video" ? (
                <video
                  ref={videoRef}
                  src="/videos/sitelens-workbench-demo.mp4"
                  poster="/videos/sitelens-workbench-poster.png"
                  autoPlay={!shouldReduceMotion}
                  loop
                  muted
                  playsInline
                  aria-label="Animated walkthrough of the live SiteLens workbench checking CH-4B placement and PO-4422 receiving variance"
                  className="w-full h-auto block"
                />
              ) : (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src="/videos/sitelens-workbench-demo.gif"
                  alt="Animated GIF walkthrough of the live SiteLens workbench checking CH-4B placement and PO-4422 receiving variance"
                  width={1280}
                  height={760}
                  className="w-full h-auto block"
                />
              )}
            </div>

            <figcaption className="border-t border-sl-hairline-strong bg-sl-surface px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-sl-mute">
              <span>
                Real Chromium capture of <code className="font-mono text-sl-ink">/workbench</code> against FastAPI &amp; SQLite.
              </span>
              <Link
                href="/workbench"
                className="font-medium text-sl-brand-hover hover:underline whitespace-nowrap"
              >
                Open live workbench
              </Link>
            </figcaption>
          </figure>
        </section>

        {/* Warm Architectural Imagery 2x2 Grid + Ruled Operational Workflows */}
        <section
          id="specification"
          className="scroll-mt-20 border-t border-sl-hairline py-20 sm:py-24"
        >
          <div className="max-w-[1312px] mx-auto px-4 sm:px-8 space-y-16">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-start">
              <figure
                data-slot="penthouse"
                data-alt="Warm overcast precast concrete mechanical penthouse with stainless steel chillers and manifolds"
                className="min-w-0 space-y-3"
              >
                <div className="aspect-[16/9] w-full rounded-card overflow-hidden shadow-[var(--edge-stock),var(--cast-stock)]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/images/chiller-bay-warm.jpg"
                    alt="Warm architectural concrete mechanical bay matching Level 4 North Sheet M-401"
                    width={1376}
                    height={768}
                    loading="lazy"
                    className="w-full h-full object-cover"
                  />
                </div>
                <figcaption className="text-xs text-sl-mute leading-relaxed">
                  Level 4 North Penthouse, Project Horizon. Sheet M-401 pins chiller units at Grid C4 before bolting.
                </figcaption>
              </figure>

              <figure
                data-slot="gate"
                data-alt="Concrete receiving courtyard with galvanized conduit racks and switchgear cabinets"
                className="min-w-0 space-y-3"
              >
                <div className="aspect-[16/9] w-full rounded-card overflow-hidden shadow-[var(--edge-stock),var(--cast-stock)]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/images/gate-receiving-daylight.jpg"
                    alt="Gate B receiving courtyard with conduit racks and wrapped switchgear cabinets"
                    width={1200}
                    height={896}
                    loading="lazy"
                    className="w-full h-full object-cover"
                  />
                </div>
                <figcaption className="text-xs text-sl-mute leading-relaxed">
                  Gate B receiving bay. Packing-slip line counts reconcile open POs prior to Bill of Lading signature.
                </figcaption>
              </figure>

              <figure
                data-slot="electrical"
                data-alt="Daylight-lit concrete electrical equipment room with commercial switchboards and overhead EMT conduits"
                className="min-w-0 space-y-3"
              >
                <div className="aspect-[16/9] w-full rounded-card overflow-hidden shadow-[var(--edge-stock),var(--cast-stock)]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/images/electrical-panel-room-warm.jpg"
                    alt="Level 2 Electrical Room housing Square D panelboards referenced in Sheet E-201"
                    width={1376}
                    height={768}
                    loading="lazy"
                    className="w-full h-full object-cover"
                  />
                </div>
                <figcaption className="text-xs text-sl-mute leading-relaxed">
                  Level 2 Electrical Room, Sheet E-201. Ambiguous voice notes across LP-2A and LP-2B pause for sign-off.
                </figcaption>
              </figure>

              <figure
                data-slot="yard"
                data-alt="Concrete generator yard pad with matte grey standby enclosure, stainless exhaust risers, and perimeter bollards"
                className="min-w-0 space-y-3"
              >
                <div className="aspect-[16/9] w-full rounded-card overflow-hidden shadow-[var(--edge-stock),var(--cast-stock)]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/images/generator-yard-warm.jpg"
                    alt="North Yard generator pad enclosure pinned to Sheet YARD-01"
                    width={1376}
                    height={768}
                    loading="lazy"
                    className="w-full h-full object-cover"
                  />
                </div>
                <figcaption className="text-xs text-sl-mute leading-relaxed">
                  North Generator Yard Pad 01, Sheet YARD-01. Equipment nameplates verify pad assignment against PO-4421.
                </figcaption>
              </figure>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 pt-4">
              <div className="lg:col-span-4 space-y-3">
                <h2 className="font-display font-semibold text-3xl sm:text-[40px] tracking-[-0.03em] leading-[1.06] text-sl-ink">
                  Cited operational checks.
                </h2>
                <p className="text-base text-sl-secondary leading-relaxed max-w-[36ch]">
                  Three workflows anchored to physical field capture, local privacy redaction, and
                  purchase order truth.
                </p>
              </div>

              <div className="lg:col-span-8 border-t border-b border-sl-hairline-strong divide-y divide-sl-hairline-strong">
                {WORKFLOW_ROWS.map((row, index) => (
                  <div
                    key={row.scenarioId}
                    className="py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-2 max-w-[58ch]">
                      <div className="flex flex-wrap items-baseline gap-3">
                        <span className="text-sm font-semibold text-sl-brand tabular-figures">
                          0{index + 1}
                        </span>
                        <h3 className="font-display text-lg font-semibold text-sl-ink">{row.title}</h3>
                        <span className="text-xs text-sl-secondary rounded-stock border border-sl-hairline bg-sl-recessed px-2 py-0.5 tabular-figures">
                          {row.tool}
                        </span>
                      </div>
                      <p className="text-sm text-sl-secondary leading-relaxed">{row.summary}</p>
                    </div>
                    <Link
                      href={`/workbench?scenario=${encodeURIComponent(row.scenarioId)}`}
                      className="shrink-0 inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 co-btn-card text-xs font-medium text-sl-ink whitespace-nowrap"
                    >
                      {row.actionLabel}
                      <ArrowUpRight className="w-3.5 h-3.5 text-sl-brand" strokeWidth={1.75} aria-hidden="true" />
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* The Charcoal Ink Board: Cotton Stationery Laid Over Dark Ground */}
        <section
          id="architecture"
          className="scroll-mt-20 border-t border-sl-cmd-border py-20 sm:py-24 bg-sl-cmd text-white"
        >
          <div className="max-w-[1312px] mx-auto px-4 sm:px-8 space-y-12">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end">
              <div className="lg:col-span-7 space-y-3">
                <h2 className="font-display font-semibold text-3xl sm:text-[42px] tracking-[-0.03em] leading-[1.06] text-white">
                  End-to-end verification contract.
                </h2>
                <p className="text-base text-sl-cmd-mute leading-relaxed max-w-[54ch]">
                  Every capture clears local PII scrubbing and deterministic SQLite linking before SiteLens issues a verdict or Amber receipt.
                </p>
              </div>
              <div className="lg:col-span-5 lg:text-right space-y-1">
                <div className="font-display font-semibold text-5xl sm:text-6xl tracking-[-0.04em] leading-none text-sl-brand-bright tabular-figures">
                  0.78
                </div>
                <p className="text-xs text-sl-cmd-mute">
                  Minimum auto-clear confidence before human handoff escalates
                </p>
              </div>
            </div>

            {/* Cotton Stationery laid directly onto the ink board */}
            <div className="co-stock-cast overflow-hidden">
              <ol className="grid grid-cols-1 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-sl-hairline">
                {PIPELINE_STAGES.map((stage, idx) => {
                  const selected = activeStageIdx === idx;
                  return (
                    <li key={stage.title}>
                      <button
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setActiveStageIdx(idx)}
                        className={`w-full h-full text-left p-6 space-y-2 transition-colors duration-150 ${
                          selected
                            ? "bg-sl-brand-tint shadow-[inset_0_-3px_0_0_rgb(var(--sl-brand))]"
                            : "bg-sl-surface hover:bg-sl-recessed"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-xs font-semibold tabular-figures ${
                              selected ? "text-sl-brand-hover" : "text-sl-brand"
                            }`}
                          >
                            Stage {stage.code}
                          </span>
                          <span
                            aria-hidden="true"
                            className={`w-2 h-2 rounded-full ${
                              selected ? "bg-sl-brand" : "bg-sl-hairline-strong"
                            }`}
                          />
                        </div>
                        <div className="text-base font-semibold text-sl-ink">{stage.title}</div>
                        <p className="text-xs text-sl-secondary leading-relaxed">{stage.detail}</p>
                      </button>
                    </li>
                  );
                })}
              </ol>

              {activeStage && (
                <div className="border-t border-sl-hairline-strong bg-sl-recessed text-sl-ink px-6 py-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-sl-brand tabular-figures">
                    Stage {activeStage.code} invariant
                  </span>
                  <span className="text-sl-secondary tabular-figures">{activeStage.invariant}</span>
                </div>
              )}
            </div>

            <div className="co-stock overflow-x-auto">
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="border-b border-sl-hairline-strong bg-sl-recessed text-xs font-semibold text-sl-ink">
                    <th scope="col" className="py-3.5 px-4">Constraint</th>
                    <th scope="col" className="py-3.5 px-4">Threshold or rule</th>
                    <th scope="col" className="py-3.5 px-4">Runtime behavior</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sl-hairline bg-sl-surface">
                  {SPEC_RULES.map((rule) => (
                    <tr key={rule.parameter}>
                      <td className="py-3.5 px-4 font-semibold text-sl-ink whitespace-nowrap">
                        {rule.parameter}
                      </td>
                      <td className="py-3.5 px-4 tabular-figures text-xs text-sl-brand font-medium whitespace-nowrap">
                        {rule.value}
                      </td>
                      <td className="py-3.5 px-4 text-sl-secondary">{rule.behavior}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Conversational Ruled FAQ */}
        <section id="faq" className="scroll-mt-20 py-20 sm:py-24">
          <div className="max-w-[1312px] mx-auto px-4 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12">
            <div className="lg:col-span-4 space-y-3">
              <h2 className="font-display font-semibold text-3xl sm:text-[40px] tracking-[-0.03em] leading-[1.06] text-sl-ink">
                Questions
              </h2>
              <p className="text-base text-sl-secondary leading-relaxed max-w-[36ch]">
                How privacy scrubbing, offline mode, and Amber MCP parity work on active sites.
              </p>
            </div>

            <div className="lg:col-span-8 border-t border-b border-sl-hairline-strong divide-y divide-sl-hairline-strong">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaq === idx;
                const panelId = `faq-panel-${idx}`;
                return (
                  <div key={item.q}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={isOpen ? panelId : undefined}
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="w-full min-h-[56px] flex items-center justify-between gap-4 py-4 text-left group transition-colors duration-150"
                    >
                      <span className="text-sm sm:text-base font-medium text-sl-ink group-hover:text-sl-brand transition-colors">
                        {item.q}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-sl-ink group-hover:text-sl-brand shrink-0 transition-transform duration-200 ${
                          isOpen ? "rotate-180 text-sl-brand" : ""
                        }`}
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    </button>
                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div
                          id={panelId}
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: "auto" }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={
                            shouldReduceMotion
                              ? { duration: 0 }
                              : { duration: 0.18, ease: [0.16, 1, 0.3, 1] }
                          }
                          className="overflow-hidden"
                        >
                          <div className="pb-5 text-sm text-sl-secondary leading-relaxed max-w-[58ch]">
                            {item.a}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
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
            <Link
              href="/workbench"
              className="min-h-[32px] inline-flex items-center hover:text-sl-ink hover:underline whitespace-nowrap transition-colors"
            >
              Live workbench
            </Link>
            <Link
              href="/docs"
              className="min-h-[32px] inline-flex items-center hover:text-sl-ink hover:underline whitespace-nowrap transition-colors"
            >
              Docs
            </Link>
            <Link
              href="/pitch"
              className="min-h-[32px] inline-flex items-center hover:text-sl-ink hover:underline whitespace-nowrap transition-colors"
            >
              Pitch
            </Link>
            <a
              href="#specification"
              className="min-h-[32px] inline-flex items-center hover:text-sl-ink hover:underline whitespace-nowrap transition-colors"
            >
              Workflows
            </a>
            <a
              href="#architecture"
              className="min-h-[32px] inline-flex items-center hover:text-sl-ink hover:underline whitespace-nowrap transition-colors"
            >
              Guarantees
            </a>
            <a
              href="#faq"
              className="min-h-[32px] inline-flex items-center hover:text-sl-ink hover:underline whitespace-nowrap transition-colors"
            >
              Questions
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
