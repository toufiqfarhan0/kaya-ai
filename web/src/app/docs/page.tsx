import React from "react";
import Link from "next/link";
import { ArrowUpRight, CopyCheck, Database, FileCheck2, ShieldCheck, Terminal } from "lucide-react";
import { NavBar } from "@/components/ui/nav";

const NAV_ITEMS = [
  { label: "Workflows", href: "/#specification" },
  { label: "Guarantees", href: "/#architecture" },
  { label: "Docs", href: "/docs" },
  { label: "Pitch", href: "/pitch" },
  { label: "FAQ", href: "/#faq" },
];

const WORKFLOW_GUIDE = [
  {
    step: "01",
    tab: "Equipment",
    tool: "verify_site_equipment",
    title: "Check equipment placement against CAD sheets",
    how: "Open the Equipment tab, optionally enter a room or zone hint, and drop a nameplate photo or run the CH-4B Room 302 scenario.",
    outcome:
      "SiteLens blurs worker faces via OpenCV, parses serial/model text, and pins Observed vs. Specified CAD sheets side by side to stop wrong-floor bolting.",
  },
  {
    step: "02",
    tab: "Gate slip",
    tool: "reconcile_gate_delivery",
    title: "Reconcile vendor packing slips at receiving",
    how: "Select Gate slip, attach a packing-slip photo (or click Gate B slip PO-4422), and compare delivered quantities against open purchase orders.",
    outcome:
      "Displays line-by-line receipt ratios and lets clerks copy an evidence-hashed OS&D hold notice before signing the Bill of Lading.",
  },
  {
    step: "03",
    tab: "Site walk",
    tool: "process_site_walk_audio",
    title: "Turn walkdown audio into cited actions",
    how: "Upload a site-walk .wav recording, tap Voice note (Mic) or a one-tap quick-note preset, or paste plain-English field notes inside Site walk.",
    outcome:
      "Personal names scrub to role IDs (SUPT-01, DRIVER-ANON). Multi-sentence memos split into timestamped [Note N] segments, and ambiguous panel references pause cleanly for one-click human confirmation.",
  },
  {
    step: "04",
    tab: "Locate",
    tool: "locate_material",
    title: "Find warehouse staging racks and install drawings",
    how: "Open Locate and search an asset tag such as SWB-M1, CH-4B, or LUG-KIT-400A.",
    outcome:
      "Returns exact rack or laydown coordinates alongside the target installation floorplan and linked schedule activity.",
  },
];

const MCP_TOOLS = [
  {
    tool: "verify_site_equipment",
    input: "project_id, image_path_or_b64, observed_zone_hint?, qr_text?",
    output: "WRONG_LOCATION_CRITICAL / VERIFIED_MATCH / SPEC_MISMATCH / AMBIGUOUS_HANDOFF + SVG pins",
  },
  {
    tool: "reconcile_gate_delivery",
    input: "project_id, slip_image_path_or_b64, po_number_hint?, driver_id?",
    output: "SHORT_SHIPMENT_HOLD / WRONG_ITEM_HOLD / DELIVERY_COMPLETE + line variance diff table",
  },
  {
    tool: "process_site_walk_audio",
    input: "project_id, audio_path_or_b64, speaker_role?",
    output: "CONTAINS_AMBIGUITIES_REVIEW / ACTIONS_EXTRACTED / NO_SYSTEM_ENTITIES_FOUND + deltas",
  },
  {
    tool: "locate_material",
    input: "project_id, query_tag_or_serial",
    output: "LOCATED / AMBIGUOUS_HANDOFF / UNMATCHED_FLAG + storage rack bay, zone context, and target floorplan",
  },
  {
    tool: "get_zone_context",
    input: "project_id, zone_id",
    output: "Staged materials, planned PO deliveries, schedule activities, and sibling sheet zones",
  },
  {
    tool: "resolve_human_handoff",
    input: "handoff_id, selected_entity_id, decision, idempotency_key, reviewer_role?, notes?",
    output: "HANDOFF_RESOLVED receipt with duplicate-write idempotency lock",
  },
  {
    tool: "list_projects",
    input: "none",
    output: "Indexed SQLite projects with zone counts, PO line counts, and open handoffs",
  },
];

export default function DocsPage() {
  return (
    <div className="min-h-screen bg-sl-canvas text-sl-ink flex flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[var(--z-toast)] co-btn-ink px-4 py-2 text-xs font-medium"
      >
        Skip to main content
      </a>

      <NavBar activePath="/docs" items={NAV_ITEMS} />

      <main id="main-content" className="flex-1 min-w-0">
        {/* Felt Desk Docs Opener */}
        <section className="co-desk border-b border-sl-hairline py-14 sm:py-20">
          <div className="max-w-[1312px] mx-auto px-4 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-7 space-y-5">
              <h1 className="font-display font-semibold text-4xl sm:text-5xl lg:text-[54px] tracking-[-0.03em] leading-[1.04] text-sl-ink">
                How teams and Amber use SiteLens.
              </h1>
              <p className="text-[17px] text-sl-secondary leading-[1.6] max-w-[54ch]">
                Run inspections in the browser, load project bundles, and call Amber MCP.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href="/workbench"
                  className="inline-flex items-center gap-2 min-h-[46px] px-6 py-2.5 co-btn-ink text-sm font-medium whitespace-nowrap"
                >
                  Open live workbench
                  <ArrowUpRight className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                </Link>
                <Link
                  href="/pitch"
                  className="inline-flex items-center gap-2 min-h-[46px] px-5 py-2.5 co-btn-card text-sm font-medium whitespace-nowrap"
                >
                  View hackathon deck
                </Link>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="co-stock-cast p-6 space-y-4">
                <div className="flex items-center justify-between gap-2 border-b border-sl-hairline pb-3">
                  <span className="text-sm font-semibold text-sl-ink">Quick local launch</span>
                  <span className="text-xs font-medium text-sl-brand tabular-figures">Windows / Docker</span>
                </div>
                <div className="rounded-inner bg-sl-cmd p-4 font-mono text-xs text-white space-y-1.5 overflow-x-auto tabular-figures">
                  <div><span className="text-sl-cmd-mute"># One-command launcher (:3000 UI + :8000 API)</span></div>
                  <div>.\run.ps1</div>
                  <div className="pt-2"><span className="text-sl-cmd-mute"># Optional Amber MCP streamable HTTP (:8001)</span></div>
                  <div>python -m app.mcp_server --transport streamable-http --port 8001</div>
                </div>
                <p className="text-xs text-sl-mute leading-relaxed">
                  Local mode runs RapidOCR offline at $0.00 cost. Set <code className="font-mono text-sl-ink">SITELENS_MODE=hybrid</code> with <code className="font-mono text-sl-ink">GEMINI_API_KEY</code> to enable Gemini Flash Lite extraction.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Step-by-Step Website Usage Guide */}
        <section className="max-w-[1312px] mx-auto px-4 sm:px-8 py-16 sm:py-20 space-y-10">
          <div className="space-y-2 max-w-[54ch]">
            <h2 className="font-display font-semibold text-3xl sm:text-[38px] tracking-[-0.03em] leading-[1.08] text-sl-ink">
              Four verification workflows on the workbench
            </h2>
            <p className="text-base text-sl-secondary leading-relaxed">
              Every action inside the workbench calls the shared SQLite ground-truth service and emits a signed <code className="font-mono text-sm text-sl-ink">SiteLensResponse</code> JSON envelope.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {WORKFLOW_GUIDE.map((item) => (
              <article key={item.step} className="co-stock p-6 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-sl-brand tabular-figures">
                    Workflow {item.step} / Tab: {item.tab}
                  </span>
                  <span className="text-xs font-mono bg-sl-recessed border border-sl-hairline px-2 py-0.5 rounded-stock text-sl-secondary tabular-figures">
                    {item.tool}
                  </span>
                </div>
                <h3 className="font-display text-lg font-semibold text-sl-ink">{item.title}</h3>
                <p className="text-sm text-sl-secondary leading-relaxed">{item.how}</p>
                <div className="border-t border-sl-hairline pt-3 text-xs text-sl-mute leading-relaxed">
                  <strong className="font-medium text-sl-ink">Result: </strong>
                  {item.outcome}
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* Bring Your Own Project & Safety Gates */}
        <section className="border-t border-b border-sl-hairline bg-sl-recessed py-16 sm:py-20">
          <div className="max-w-[1312px] mx-auto px-4 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-6 co-stock p-6 space-y-4">
              <div className="flex items-center gap-2.5">
                <Database className="w-4 h-4 text-sl-brand shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <h2 className="font-display text-xl font-semibold text-sl-ink">
                  Import custom site bundles (BYOD)
                </h2>
              </div>
              <p className="text-sm text-sl-secondary leading-relaxed">
                Click <strong>Registry</strong> or <strong>Import project</strong> above the workbench tabs, switch to <strong>Import project</strong>, and fill in the <strong>Quick-add jobsite form</strong>, upload a <code className="font-mono text-xs text-sl-ink">.json</code> file, or load a sample template containing your <code className="font-mono text-xs text-sl-ink">project_id</code>, <code className="font-mono text-xs text-sl-ink">zones</code>, and <code className="font-mono text-xs text-sl-ink">po_lines</code>.
              </p>
              <p className="text-sm text-sl-secondary leading-relaxed">
                Imported projects become immediately queryable in the project selector dropdown and across all seven Amber MCP tools with inline validation on malformed bundles. Watch the whole-site animated walkthrough on the <Link href="/#workbench" className="underline underline-offset-4 text-sl-ink font-medium hover:text-sl-brand">overview page</Link>.
              </p>
              <div className="border-t border-sl-hairline pt-3 space-y-1.5 text-xs text-sl-secondary leading-relaxed">
                <div className="font-semibold text-sl-ink">Live Samples Category vs. Real Photos (Camera / Google Search)</div>
                <p>
                  The preset bar runs seeded <strong>Live Samples</strong> on Project Horizon (<code className="font-mono text-sl-ink">CH-4B</code>, <code className="font-mono text-sl-ink">PO-4422</code>, <code className="font-mono text-sl-ink">LP-2A/2B</code>, <code className="font-mono text-sl-ink">GEN-01</code>, <code className="font-mono text-sl-ink">glare</code>, <code className="font-mono text-sl-ink">PMP-999</code>), alongside 3 companion seeded sites in the selector (<code className="font-mono text-sl-ink">PROJ-AURORA-FAB</code>, <code className="font-mono text-sl-ink">PROJ-MERIDIAN-T2</code>, <code className="font-mono text-sl-ink">PROJ-SAHYADRI-MED</code>). To test any real <code className="font-mono text-sl-ink">PNG</code>/<code className="font-mono text-sl-ink">JPEG</code>/<code className="font-mono text-sl-ink">WEBP</code> nameplate or packing slip (&le;10 MB) from a phone camera or Google Images: upload directly to trigger <code className="font-mono text-sl-ink">UNMATCHED_FLAG</code> safety if unindexed, or add that asset in <strong>Quick-add jobsite form</strong> first to verify room placement &amp; specs end to end.
                </p>
              </div>
            </div>

            <div className="lg:col-span-6 co-stock p-6 space-y-4">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-4 h-4 text-sl-brand shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <h2 className="font-display text-xl font-semibold text-sl-ink">
                  Confidence holds, privacy, &amp; idempotency
                </h2>
              </div>
              <ul className="space-y-2.5 text-sm text-sl-secondary leading-relaxed">
                <li className="flex items-start gap-2">
                  <FileCheck2 className="w-4 h-4 text-sl-brand shrink-0 mt-1" strokeWidth={1.75} aria-hidden="true" />
                  <span>Scores below <strong className="text-sl-ink tabular-figures">0.78</strong> escalate to <code className="font-mono text-xs text-sl-ink">AMBIGUOUS_HANDOFF</code> instead of guessing.</span>
                </li>
                <li className="flex items-start gap-2">
                  <CopyCheck className="w-4 h-4 text-sl-brand shrink-0 mt-1" strokeWidth={1.75} aria-hidden="true" />
                  <span>Confirming an ambiguous item records a unique <code className="font-mono text-xs text-sl-ink">idempotency_key</code> so repeated clicks return the original signed receipt.</span>
                </li>
                <li className="flex items-start gap-2">
                  <Terminal className="w-4 h-4 text-sl-brand shrink-0 mt-1" strokeWidth={1.75} aria-hidden="true" />
                  <span>OpenCV Haar cascades blur detected faces locally before cloud VLM calls, while transcript names redact to synthetic role IDs.</span>
                </li>
              </ul>
            </div>
          </div>
        </section>

        {/* Reference Site Environment Plates (Matching Dimensions) */}
        <section className="max-w-[1312px] mx-auto px-4 sm:px-8 py-16 sm:py-20 space-y-10">
          <div className="space-y-2 max-w-[54ch]">
            <h2 className="font-display font-semibold text-3xl sm:text-[36px] tracking-[-0.03em] leading-[1.08] text-sl-ink">
              Seeded Project Horizon reference scenes
            </h2>
            <p className="text-base text-sl-secondary leading-relaxed">
              Project Horizon models a 12MW Tier-III data center with 8 indexed PO lines, 6 CAD drawing zones, and 4 architectural SVG sheets.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-start">
            <figure
              data-slot="docs-penthouse"
              data-alt="Level 4 North Penthouse mechanical chiller bay pinned to Sheet M-401"
              className="min-w-0 space-y-2.5"
            >
              <div className="aspect-[16/9] w-full rounded-card overflow-hidden shadow-[var(--edge-stock),var(--cast-stock)]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/images/chiller-bay-warm.jpg"
                  alt="Level 4 North Penthouse mechanical chiller bay pinned to Sheet M-401"
                  width={1376}
                  height={768}
                  loading="lazy"
                  className="w-full h-full object-cover"
                />
              </div>
              <figcaption className="text-xs text-sl-mute leading-relaxed">
                Sheet M-401 specifies Level 4 North Penthouse placement for Trane CGAM-120 chiller CH-4B.
              </figcaption>
            </figure>

            <figure
              data-slot="docs-electrical"
              data-alt="Level 2 Electrical Room switchboard and panelboard lineup pinned to Sheet E-201"
              className="min-w-0 space-y-2.5"
            >
              <div className="aspect-[16/9] w-full rounded-card overflow-hidden shadow-[var(--edge-stock),var(--cast-stock)]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/images/electrical-panel-room-warm.jpg"
                  alt="Level 2 Electrical Room switchboard and panelboard lineup pinned to Sheet E-201"
                  width={1376}
                  height={768}
                  loading="lazy"
                  className="w-full h-full object-cover"
                />
              </div>
              <figcaption className="text-xs text-sl-mute leading-relaxed">
                Sheet E-201 maps Level 2 panelboards LP-2A and LP-2B for human handoff disambiguation.
              </figcaption>
            </figure>
          </div>
        </section>

        {/* Amber MCP Server Tool Reference */}
        <section className="border-t border-sl-cmd-border bg-sl-cmd text-white py-16 sm:py-20">
          <div className="max-w-[1312px] mx-auto px-4 sm:px-8 space-y-8">
            <div className="space-y-2 max-w-[54ch]">
              <h2 className="font-display font-semibold text-3xl sm:text-[38px] tracking-[-0.03em] leading-[1.08] text-white">
                Connecting Kaya Amber over MCP
              </h2>
              <p className="text-sm text-sl-cmd-mute leading-relaxed">
                All seven SiteLens MCP tools run headlessly over <code className="font-mono text-white">stdio</code> or <code className="font-mono text-white">streamable-http</code> against the identical SQLite service and JSON schema.
              </p>
            </div>

            <div className="co-stock overflow-x-auto">
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="border-b border-sl-hairline-strong bg-sl-recessed text-xs font-semibold text-sl-ink">
                    <th scope="col" className="py-3 px-4">MCP tool</th>
                    <th scope="col" className="py-3 px-4">Primary arguments</th>
                    <th scope="col" className="py-3 px-4">Verified output behavior</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sl-hairline bg-sl-surface">
                  {MCP_TOOLS.map((row) => (
                    <tr key={row.tool}>
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-sl-brand whitespace-nowrap">
                        {row.tool}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-sl-ink">{row.input}</td>
                      <td className="py-3 px-4 text-xs text-sl-secondary">{row.output}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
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
            <Link href="/" className="min-h-[32px] inline-flex items-center hover:text-sl-ink hover:underline whitespace-nowrap transition-colors">
              Overview
            </Link>
            <Link href="/workbench" className="min-h-[32px] inline-flex items-center hover:text-sl-ink hover:underline whitespace-nowrap transition-colors">
              Live workbench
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
