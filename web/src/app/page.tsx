"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronDown,
  ShieldAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { NavBar } from "@/components/ui/nav";
import { SiteLensWorkbench } from "@/components/SiteLensWorkbench";
import type { ProjectOverview } from "@/lib/types";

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
    invariant: "multipart/form-data · exif strip · MIME & magic-byte validation",
  },
  {
    code: "02",
    title: "Local Privacy Firewall",
    detail: "OpenCV blurs faces locally while regex scrubbing removes worker names before inference.",
    invariant: "faces_blurred >= 0 · pii_redacted: true · person_tracking_disabled: true",
  },
  {
    code: "03",
    title: "Deterministic Truth Linker",
    detail: "Matches SQLite POs, submittals, and CAD zones. Halts below 78% confidence.",
    invariant: "confidence < 0.78 -> AMBIGUOUS_HANDOFF · unlisted tag -> UNMATCHED_FLAG",
  },
  {
    code: "04",
    title: "Amber MCP & SHA-256",
    detail: "Returns cited verdicts, idempotent handoffs, and immutable audit hashes.",
    invariant: "SiteLensResponse JSON · stdio / streamable-http · sha256 evidence_hash",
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
            fill="#181817"
            stroke="#b8330a"
            strokeWidth="1.5"
          />
          <text
            x="16"
            y="24"
            fill="#f06a3d"
            fontSize="9.5"
            fontWeight="700"
          >
            SHEET M-301 / LEVEL 3
          </text>
          <rect
            x="20"
            y="36"
            width="168"
            height="74"
            fill="none"
            stroke="#595750"
            strokeDasharray="3 3"
            strokeWidth="1"
          />
          <line x1="88" y1="36" x2="88" y2="110" stroke="#2e2e2b" strokeWidth="1" />
          <line x1="20" y1="74" x2="188" y2="74" stroke="#2e2e2b" strokeWidth="1" />
          <text x="26" y="49" fill="#a8a69e" fontSize="9.5">
            GRID B3 / L3-PLANT-302
          </text>
          {/* Observed Vermilion Pin */}
          <rect x="61" y="75" width="14" height="14" fill="rgba(184, 51, 10, 0.25)" stroke="#f06a3d" strokeWidth="1" />
          <rect x="65" y="79" width="6" height="6" fill="#f06a3d" />
          <rect x="86" y="71" width="84" height="22" fill="#b8330a" />
          <text
            x="93"
            y="85.5"
            fill="#ffffff"
            fontSize="9"
            fontWeight="700"
          >
            CH-4B FOUND
          </text>

          {/* Elevation Delta Vector */}
          <path
            d="M 206 66 L 274 66"
            stroke="#f06a3d"
            strokeWidth="1.75"
            strokeDasharray="4 3"
          />
          <polygon points="272,61 280,66 272,71" fill="#f06a3d" />
          <rect x="210" y="40" width="60" height="18" fill="#111111" stroke="#f06a3d" strokeWidth="1" />
          <text
            x="240"
            y="52"
            textAnchor="middle"
            fill="#f06a3d"
            fontSize="9"
            fontWeight="700"
          >
            +1 FLOOR
          </text>

          {/* Sheet M-401 (Specified) */}
          <rect
            x="284"
            y="6"
            width="190"
            height="120"
            fill="#181817"
            stroke="#a8a69e"
            strokeWidth="1.2"
          />
          <text
            x="294"
            y="24"
            fill="#ffffff"
            fontSize="9.5"
            fontWeight="700"
          >
            SHEET M-401 / LEVEL 4
          </text>
          <rect
            x="298"
            y="36"
            width="162"
            height="74"
            fill="none"
            stroke="#595750"
            strokeDasharray="3 3"
            strokeWidth="1"
          />
          <line x1="398" y1="36" x2="398" y2="110" stroke="#2e2e2b" strokeWidth="1" />
          <line x1="298" y1="68" x2="460" y2="68" stroke="#2e2e2b" strokeWidth="1" />
          <text x="304" y="49" fill="#a8a69e" fontSize="9.5">
            GRID C4 / L4-PENTHOUSE-N
          </text>
          {/* Specified Monochrome Reticle */}
          <rect
            x="404"
            y="68"
            width="16"
            height="16"
            fill="rgba(255, 255, 255, 0.1)"
            stroke="#ffffff"
            strokeWidth="1.2"
            strokeDasharray="3 2"
          />
          <rect x="409" y="73" width="6" height="6" fill="#ffffff" />
          <rect x="304" y="68" width="84" height="22" fill="#111111" stroke="#ffffff" strokeWidth="1" />
          <text
            x="311"
            y="82.5"
            fill="#ffffff"
            fontSize="9"
            fontWeight="700"
          >
            SPECIFIED
          </text>
        </svg>

      {/* Side-by-side spatial delta strip */}
      <dl className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-sl-cmd-border border-t border-sl-cmd-border pt-2.5 text-xs">
        <div className="py-1 sm:pr-3 space-y-0.5">
          <dt className="text-xs text-sl-cmd-mute">Observed on site</dt>
          <dd className="font-semibold text-sl-brand-bright tabular-figures">
            L3-PLANT-302 / M-301 B3
          </dd>
        </div>
        <div className="py-1 sm:pl-3 space-y-0.5">
          <dt className="text-xs text-sl-cmd-mute">Specified on drawing</dt>
          <dd className="font-semibold text-white tabular-figures">
            L4-PENTHOUSE-N / M-401 C4
          </dd>
        </div>
      </dl>
    </div>
  );
}

export default function SiteLensLandingPage() {
  const [overview, setOverview] = useState<ProjectOverview | null>(null);
  const [trigger, setTrigger] = useState<{ scenarioId: string; nonce: number } | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [activeStageIdx, setActiveStageIdx] = useState<number>(2);
  const shouldReduceMotion = useReducedMotion();

  function scrollBehaviorPref(): ScrollBehavior {
    if (
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      return "auto";
    }
    return "smooth";
  }

  function jumpToScenario(scenarioId: string) {
    setTrigger((prev) => ({ scenarioId, nonce: (prev?.nonce ?? 0) + 1 }));
    if (typeof document !== "undefined") {
      document.getElementById("workbench")?.scrollIntoView({ behavior: scrollBehaviorPref() });
    }
  }

  const openHandoffs = overview?.open_handoffs.length ?? 0;
  const navMeta = overview
    ? `${overview.po_lines.length} PO lines / ${openHandoffs} open`
    : "Local / Amber MCP";

  const activeStage = PIPELINE_STAGES[activeStageIdx] ?? PIPELINE_STAGES[0];

  return (
    <div className="min-h-screen bg-sl-canvas text-sl-ink flex flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 bg-sl-brand text-white px-4 py-2 text-xs font-semibold rounded-none"
      >
        Skip to main content
      </a>

      <NavBar
        items={[
          { label: "Workbench", href: "#workbench" },
          { label: "Workflows", href: "#specification" },
          { label: "Guarantees", href: "#architecture" },
          { label: "FAQ", href: "#faq" },
        ]}
        meta={navMeta}
        liveDot={Boolean(overview)}
      />

      <main id="main-content" className="flex-1 min-w-0">
        {/* Flat Obsidian Broadsheet Opening Plate */}
        <section className="sl-cmd-grid text-white border-b border-sl-cmd-border">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 pt-10 sm:pt-14 pb-16 sm:pb-20">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
              {/* Left: Single Roman Display Statement + Single Primary CTA */}
              <div className="lg:col-span-6 min-w-0 space-y-6">
                <h1 className="text-4xl sm:text-5xl lg:text-[56px] font-bold tracking-[-0.03em] leading-[1.03] text-white text-balance break-words">
                  <span className="block">Your site.</span>
                  <span className="block">Your drawings.</span>
                  <span className="block">Never guess.</span>
                </h1>

                <p className="text-base text-sl-cmd-mute leading-relaxed max-w-[46ch]">
                  Verify equipment placement against drawings, catch gate short-shipments, and
                  block ungrounded installs.
                </p>

                <div className="pt-1">
                  <Button
                    variant="brand"
                    size="lg"
                    onClick={() => {
                      if (typeof document !== "undefined") {
                        document
                          .getElementById("workbench")
                          ?.scrollIntoView({ behavior: scrollBehaviorPref() });
                      }
                    }}
                  >
                    Open live workbench
                  </Button>
                </div>
              </div>

              {/* Right: Architectural Trace Proof Specimen */}
              <div className="lg:col-span-6 min-w-0">
                <div className="bg-sl-cmd-surface border border-sl-cmd-border rounded-none p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-sl-cmd-mute tabular-figures">
                      Verification trace / PO-4419
                    </span>
                    <span className="inline-flex items-center gap-1.5 border-b border-sl-brand-bright pb-0.5 text-xs font-bold text-sl-brand-bright whitespace-nowrap">
                      <ShieldAlert className="w-3.5 h-3.5 text-sl-brand-bright" strokeWidth={1.75} aria-hidden="true" />
                      WRONG FLOOR INTERCEPT
                    </span>
                  </div>

                  <SpatialTraceSchematic />

                  <dl className="grid grid-cols-1 min-[340px]:grid-cols-3 divide-y min-[340px]:divide-y-0 min-[340px]:divide-x divide-sl-cmd-border border-t border-b border-sl-cmd-border">
                    <div className="px-0 min-[340px]:px-3 py-2.5 space-y-0.5 min-[340px]:first:pl-0">
                      <dt className="text-xs text-sl-cmd-mute">Rework blocked</dt>
                      <dd className="text-sm font-bold text-white tabular-figures">
                        $50K+
                      </dd>
                    </div>
                    <div className="px-0 min-[340px]:px-3 py-2.5 space-y-0.5">
                      <dt className="text-xs text-sl-cmd-mute">Local / hybrid</dt>
                      <dd className="text-sm font-bold text-white tabular-figures">
                        $0.00 / $0.00014
                      </dd>
                    </div>
                    <div className="px-0 min-[340px]:px-3 py-2.5 space-y-0.5 min-[340px]:last:pr-0">
                      <dt className="text-xs text-sl-cmd-mute">Auto-hold gate</dt>
                      <dd className="text-sm font-bold text-sl-brand-bright tabular-figures">
                        &lt; 0.78
                      </dd>
                    </div>
                  </dl>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <span className="text-xs text-sl-cmd-mute tabular-figures">
                      RapidOCR v4 / OpenCV blur / SHA-256
                    </span>
                    <button
                      type="button"
                      onClick={() => jumpToScenario("ch4b_wrong_floor")}
                      className="inline-flex items-center gap-1.5 min-h-[36px] border-b border-sl-brand-bright pb-0.5 text-xs font-semibold text-white hover:text-sl-brand-bright whitespace-nowrap transition-colors"
                    >
                      Inspect CH-4B proof
                      <ArrowDownRight className="w-3.5 h-3.5 text-sl-brand-bright" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Flush Daylight Verification Workbench */}
        <section
          id="workbench"
          aria-label="Live SiteLens verification workbench"
          className="scroll-mt-20 max-w-[1280px] mx-auto px-4 sm:px-6 pt-10 sm:pt-12 pb-20 sm:pb-24"
        >
          <SiteLensWorkbench externalTrigger={trigger} onOverviewChange={setOverview} />
        </section>

        {/* Ruled Horizontal Ledger: Workflows */}
        <section
          id="specification"
          className="scroll-mt-20 border-t border-sl-hairline-strong py-20 sm:py-24"
        >
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12">
            <div className="lg:col-span-4 space-y-3">
              <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-sl-ink text-balance">
                Cited operational checks.
              </h2>
              <p className="text-sm text-sl-secondary leading-relaxed max-w-[38ch]">
                Three workflows anchored to physical field capture, local privacy redaction, and
                purchase order truth.
              </p>
            </div>

            <div className="lg:col-span-8 border-t border-b border-sl-hairline-strong divide-y divide-sl-hairline-strong">
              {WORKFLOW_ROWS.map((row, index) => (
                <div
                  key={row.scenarioId}
                  className="py-6 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                >
                  <div className="space-y-2 max-w-[58ch]">
                    <div className="flex flex-wrap items-baseline gap-3">
                      <span className="text-xs font-bold text-sl-brand tabular-figures">
                        0{index + 1}
                      </span>
                      <h3 className="text-base font-bold text-sl-ink">{row.title}</h3>
                      <span className="text-xs text-sl-mute bg-sl-recessed border border-sl-hairline-strong px-2 py-0.5 tabular-figures">
                        {row.tool}
                      </span>
                    </div>
                    <p className="text-sm text-sl-secondary leading-relaxed">{row.summary}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => jumpToScenario(row.scenarioId)}
                    className="shrink-0 inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-none border border-sl-ink bg-sl-surface hover:bg-sl-ink hover:text-white text-xs font-semibold text-sl-ink whitespace-nowrap transition-colors"
                  >
                    {row.actionLabel}
                    <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Continuous Horizontal Pipeline & Specification Matrix */}
        <section
          id="architecture"
          className="scroll-mt-20 border-t border-sl-hairline-strong py-20 sm:py-24 bg-sl-surface"
        >
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 space-y-10">
            <div className="max-w-2xl space-y-3">
              <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-sl-ink text-balance">
                End-to-end verification contract.
              </h2>
              <p className="text-sm text-sl-secondary leading-relaxed max-w-[56ch]">
                Every check clears local PII redaction and SQLite matching. SiteLens then issues cited proof to field crews or Amber.
              </p>
            </div>

            <div className="border border-sl-hairline-strong">
              <ol className="grid grid-cols-1 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-sl-hairline-strong">
                {PIPELINE_STAGES.map((stage, idx) => {
                  const selected = activeStageIdx === idx;
                  return (
                    <li key={stage.title}>
                      <button
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setActiveStageIdx(idx)}
                        className={`w-full h-full text-left rounded-none p-5 space-y-2 transition-colors duration-150 ${
                          selected
                            ? "bg-sl-brand-tint border-b-2 border-sl-brand"
                            : "bg-sl-surface hover:bg-sl-recessed"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-sl-brand tabular-figures">
                            Stage {stage.code}
                          </span>
                          <span
                            aria-hidden="true"
                            className={`w-2 h-2 rounded-none ${
                              selected ? "bg-sl-brand" : "bg-sl-hairline-strong"
                            }`}
                          />
                        </div>
                        <div className="text-sm font-bold text-sl-ink">{stage.title}</div>
                        <p className="text-xs text-sl-secondary leading-relaxed">{stage.detail}</p>
                      </button>
                    </li>
                  );
                })}
              </ol>

              {activeStage && (
                <div className="border-t border-sl-cmd-border bg-sl-cmd text-white px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-sl-brand-bright tabular-figures">
                    Stage {activeStage.code} invariant
                  </span>
                  <span className="text-sl-cmd-mute tabular-figures">{activeStage.invariant}</span>
                </div>
              )}
            </div>

            <div className="overflow-x-auto border-t border-b border-sl-ink">
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="border-b border-sl-hairline-strong bg-sl-recessed text-xs font-semibold text-sl-ink">
                    <th className="py-3 px-4">Constraint</th>
                    <th className="py-3 px-4">Threshold or rule</th>
                    <th className="py-3 px-4">Runtime behavior</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sl-hairline bg-sl-surface">
                  {SPEC_RULES.map((rule) => (
                    <tr key={rule.parameter}>
                      <td className="py-3.5 px-4 font-semibold text-sl-ink whitespace-nowrap">
                        {rule.parameter}
                      </td>
                      <td className="py-3.5 px-4 tabular-figures text-xs text-sl-brand font-bold whitespace-nowrap">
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

        {/* Ruled Editorial FAQ Accordion */}
        <section id="faq" className="scroll-mt-20 border-t border-sl-hairline-strong py-20 sm:py-24">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12">
            <div className="lg:col-span-4 space-y-3">
              <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-sl-ink">
                Questions
              </h2>
              <p className="text-sm text-sl-secondary leading-relaxed max-w-[36ch]">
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
                      aria-controls={panelId}
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="w-full min-h-[56px] flex items-center justify-between gap-4 py-4 text-left group transition-colors duration-150"
                    >
                      <span className="text-sm sm:text-base font-semibold text-sl-ink group-hover:text-sl-brand transition-colors">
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
                              : { duration: 0.18, ease: [0.23, 1, 0.32, 1] }
                          }
                          className="overflow-hidden"
                        >
                          <div className="pb-5 text-sm text-sl-secondary leading-relaxed max-w-[54ch]">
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

      <footer className="border-t border-sl-cmd-border bg-sl-cmd text-sl-cmd-mute py-8 px-4 sm:px-6">
        <div className="max-w-[1280px] mx-auto flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-2.5">
            <span className="w-2 h-2 bg-sl-brand-bright" aria-hidden="true" />
            <span className="font-semibold text-white">SiteLens</span>
            <span>Kaya AI Grand Challenge Track 02</span>
          </div>
          <div className="flex items-center gap-6">
            <a
              href="#workbench"
              className="min-h-[28px] inline-flex items-center hover:text-white whitespace-nowrap transition-colors"
            >
              Live workbench
            </a>
            <a
              href="#specification"
              className="min-h-[28px] inline-flex items-center hover:text-white whitespace-nowrap transition-colors"
            >
              Workflows
            </a>
            <Link
              href="/workbench"
              className="min-h-[28px] inline-flex items-center hover:text-white whitespace-nowrap transition-colors"
            >
              Field cockpit
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
