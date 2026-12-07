"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  Copy,
  Database,
  Eye,
  FileText,
  Mic,
  Pause,
  Play,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { NavBar } from "@/components/ui/nav";

const NAV_ITEMS = [
  { label: "Workflows", href: "/#specification" },
  { label: "Guarantees", href: "/#architecture" },
  { label: "Docs", href: "/docs" },
  { label: "Pitch", href: "/pitch" },
  { label: "FAQ", href: "/#faq" },
];

const STAGE_SCENES = [
  {
    id: "01",
    tab: "01 / CAPTURE",
    kicker: "PLANT ROOM FLOOR 3 · ROOM 302",
    headline: "A crew snaps Chiller CH-4B before bolting it down.",
    body: "The crane just lowered a 4-ton cooling machine onto a pad in Room 302. A supervisor snaps a quick phone photo of its metal nameplate (serial U26K04812) and hits Check.",
    badge: "PHOTO SENT · 2.4 MB PNG",
  },
  {
    id: "02",
    tab: "02 / PRIVACY",
    kicker: "LOCAL PRIVACY SHIELD · ON-DEVICE",
    headline: "Faces blurred & names scrubbed before any check runs.",
    body: "OpenCV YuNet + Haar detectors blur nearby crew faces locally, metadata tags are stripped, and personal names/phones become anonymous role badges like SUPT-01.",
    badge: "0 FACES LEAKED · METADATA STRIPPED",
  },
  {
    id: "03",
    tab: "03 / READ",
    kicker: "OFFLINE READERS · $0.00 / RUN",
    headline: "Tilted labels, QR codes, PDF slips & voices decoded offline.",
    body: "RapidOCR (with 90°/270° glare recovery) reads the Trane CGAM-120 plate cleanly. For paper PDF packing slips or voice memos, IBM docling-parse and Whisper extract exact tables and words.",
    badge: "OCR SCORE 0.98 · TRANE CGAM-120",
  },
  {
    id: "04",
    tab: "04 / COMPARE",
    kicker: "OFFICE TRUTH · ORDERS + 3D BIM",
    headline: "SiteLens catches a $50,000 wrong-floor mistake.",
    body: "Order PO-4419 Line 3 and Blueprint Sheet M-401 say CH-4B belongs upstairs in Level 4 North Penthouse — NOT Room 302. Both 2D blueprints and the 3D Isometric / IFC4 BIM model highlight the mismatch immediately.",
    badge: "STOP BEFORE BOLTING · HOLD ISSUED",
  },
  {
    id: "05",
    tab: "05 / SAFETY GATE",
    kicker: "NO GUESSING BELOW 0.78 CONFIDENCE",
    headline: "Ambiguous items pause and ask a human to confirm.",
    body: "When glare hides a serial number (0.05 readability) or a site-walk audio says “check panel 2A or 2B”, SiteLens refuses to guess and opens a locked Confirm/Reject ticket.",
    badge: "PAUSED FOR HUMAN · IDEMPOTENT LOCK",
  },
  {
    id: "06",
    tab: "06 / RECEIPT",
    kicker: "AMBER MCP & CREW GUIDANCE",
    headline: "Everyone sees plain instructions & a tamper-proof receipt.",
    body: "Field crews get Who / When / Action instructions plus a downloadable Non-Conformance report, while our AI assistant Amber receives the exact cited JSON record over MCP.",
    badge: "SHA-256 VERIFIED · CREW + AMBER SYNCED",
  },
];

const PIPELINE_STEPS = [
  { n: "01", title: "Take photo / slip / voice", desc: "Upload a phone nameplate photo, delivery slip PDF, or walkdown recording.", active: false },
  { n: "02", title: "Blur faces & strip names", desc: "Local YuNet face blur + spaCy NER remove worker identities automatically.", active: false },
  { n: "03", title: "Read labels, tables & speech", desc: "Offline RapidOCR, docling-parse PDF tables, and faster-whisper word timestamps.", active: true },
  { n: "04", title: "Check orders + 3D map", desc: "Strict lookup inside active project SQLite orders, drawings, and IFC4 3D BIM.", active: true },
  { n: "05", title: "Clear verdict or human pause", desc: "Confidence < 0.78 or ties pause for one-click sign-off instead of guessing.", active: false },
];

const INSPECTOR_PRESETS = {
  photo: {
    label: "Tilted Chiller Photo",
    sourceTitle: "ch4b_room302.png (Observed: Room 302)",
    rawText: [
      "TRANE INDUSTRIAL",
      "MODEL: CGAM-120   TAG: CH-4B",
      "SERIAL: U26K04812   480V / 3PH / 60HZ",
      "REFRIG: R-410A   WT: 8,140 LBS",
    ],
    clues: [
      { key: "CH-4B", role: "Asset Tag", tag: "EXACT" },
      { key: "U26K04812", role: "Serial Number", tag: "EXACT" },
      { key: "Room 302", role: "Observed Floor 3", tag: "MISMATCH" },
      { key: "M-401 Grid C4", role: "Specified Floor 4", tag: "HOLD" },
    ],
    badTitle: "Ordinary AI Chatbot (Risky)",
    badBody: "“Looks like a Trane 120-ton chiller! Probably fine to set on the concrete pad in Room 302.”",
    goodTitle: "SiteLens Grounded Check",
    goodBody: "CRITICAL HOLD: PO-4419 & Sheet M-401 specify Level 4 Penthouse. Do not bolt in Room 302. Show 3D floor transfer route.",
  },
  slip: {
    label: "Gate Delivery PDF",
    sourceTitle: "gate_b_po4422.pdf (Vendor Packing Slip)",
    rawText: [
      "PACKING LIST — PO-4422  |  GATE B RECEIVING",
      "Line 1: 400A Panelboard Enclosure   Ordered 2  | Shipped 2",
      "Line 2: Grounding Busbar Kit        Ordered 4  | Shipped 4",
      "Line 3: 400A Neutral Lug Kit        Ordered 6  | Shipped 4  [-2 SHORT]",
    ],
    clues: [
      { key: "PO-4422", role: "Purchase Order", tag: "EXACT" },
      { key: "Line 3 Lugs", role: "4 of 6 Received", tag: "-2 SHORT" },
      { key: "Line 1 & 2", role: "Full Count", tag: "MATCH" },
      { key: "OS&D Hold", role: "Claim Drafted", tag: "READY" },
    ],
    badTitle: "Manual Gate Sign-Off (Risky)",
    badBody: "Clerk glances at 3 pallets, signs the driver’s slip at Gate B, and discovers the missing lugs 4 days later.",
    goodTitle: "SiteLens Gate Reconciliation",
    goodBody: "SHORT_SHIPMENT_HOLD: Line 3 LUG-KIT-400A is 2 units short (4 vs. 6 open). Click once to copy an evidence-hashed OS&D claim.",
  },
  audio: {
    label: "Site-Walk Audio",
    sourceTitle: "level2_walkdown.wav (Multi-speaker memo)",
    rawText: [
      "[00:04] Speaker A: Main switchboard SWB-M1 is set on Rack B04.",
      "[00:11] Speaker B: Also panel 2A or maybe 2B needs breaker lock delayed 2 days.",
      "[00:16] Contact Bob Miller on 555-0194 before energizing.",
    ],
    clues: [
      { key: "SUPT-01 / ELEC-02", role: "Acoustic Speakers", tag: "DIARIZED" },
      { key: "[PII Scrubbed]", role: "Bob + Phone Hidden", tag: "SAFE" },
      { key: "LP-2A vs LP-2B", role: "Panel Tie Score", tag: "PAUSED" },
      { key: "+2d Delay", role: "Schedule Delta", tag: "PENDING" },
    ],
    badTitle: "Auto-Editing Schedule (Risky)",
    badBody: "Saves the unverified transcript with Bob Miller’s phone number and guesses Panel 2A without asking.",
    goodTitle: "SiteLens Safety Gate",
    goodBody: "Scrubs private names/numbers, keeps speakers separate, and locks in HUMAN REVIEW until someone confirms LP-2A or LP-2B.",
  },
} as const;

const STORY_RECEIPTS = [
  {
    step: "STEP 1 / VERIFY EQUIPMENT",
    tool: "verify_site_equipment",
    title: "Stop wrong-floor installations before cranes leave.",
    summary:
      "Snap any machine nameplate or QR code (glare, rotated 90°/270°, or slightly smudged letters like 0 vs O). SiteLens blurs worker faces, matches the serial against active POs, and displays 2D CAD sheets alongside the 3D Isometric building and IFC4 3D BIM model.",
    command: "POST /api/v1/verify-equipment/upload (file=ch4b_room302.png, observed_zone_hint=\"Room 302\")",
    receipt: `{
  "verdict": "WRONG_LOCATION_CRITICAL",
  "confidence": 0.9644,
  "matched": "CH-4B · Trane CGAM-120 (PO-4419 L3)",
  "mismatch": "Found L3-PLANT-302 (M-301) vs Specified L4-PENTHOUSE-N (M-401)",
  "action": "Hold rigging before bolting; coordinate crane lift to Level 4 Penthouse."
}`,
  },
  {
    step: "STEP 2 / CHECK TRUCK DELIVERIES",
    tool: "reconcile_gate_delivery",
    title: "Catch short counts on photo or multi-page PDF slips.",
    summary:
      "Upload a vendor packing slip image (<=10 MB) or PDF document (<=25 MB parsed offline with IBM docling-parse). SiteLens calculates delivered minus remaining open quantities per line and drafts a ready-to-send shortage claim.",
    command: "POST /api/v1/reconcile-delivery/upload (file=gate_b_po4422.png or .pdf)",
    receipt: `{
  "verdict": "SHORT_SHIPMENT_HOLD",
  "po_id": "PO-4422",
  "short_line": "Line 3 LUG-KIT-400A · Ordered 6 / Delivered 4 (-2 variance)",
  "action": "Hold Gate B sign-off and attach OS&D shortage claim before releasing driver."
}`,
  },
  {
    step: "STEP 3 / VOICE MEMOS & PRIVACY",
    tool: "process_site_walk_audio",
    title: "Separate who spoke, scrub names, pause on uncertainty.",
    summary:
      "Drop a .wav, .mp3, or .m4a site-walk recording, tap Voice note, or paste notes. Offline Whisper transcribes with word timestamps, acoustic clustering separates speakers (SUPT-01, ELEC-LEAD-02), and spaCy NER hides personal names before flagging tied panels (LP-2A vs LP-2B).",
    command: "POST /api/v1/process-site-walk/upload (file=level2_walkdown.wav)",
    receipt: `{
  "verdict": "CONTAINS_AMBIGUITIES_REVIEW",
  "confidence": 0.6800,
  "privacy": "pii_redacted=true (role tokens preserved)",
  "handoff": "Choose LP-2A or LP-2B — protected by UNIQUE idempotency_key"
}`,
  },
  {
    step: "STEP 4 / LOCATE RACKS & VIEW 3D BIM",
    tool: "locate_material",
    title: "Find staged crates, nearby gear, and live 3D models.",
    summary:
      "Search any asset tag or serial (SWB-M1, GEN-01, LUG-KIT-400A). SiteLens reveals the exact laydown rack, cross-floor 3D Isometric route, what else shares that zone, and generates a downloadable IFC4 3D BIM model for every project.",
    command: "GET /api/v1/locate-material?project_id=PROJ-HORIZON-DC1&query=SWB-M1",
    receipt: `{
  "verdict": "LOCATED",
  "storage_rack": "WH-RACK-B04 (Warehouse Bay B)",
  "install_target": "L2-ELEC-201 (Sheet E-201)",
  "bim_endpoint": "GET /api/v1/project/PROJ-HORIZON-DC1/bim.ifc"
}`,
  },
];

const SETUP_CARDS = [
  {
    step: "STEP 1",
    title: "Set up Python & backend tools",
    code: `python -m venv --system-site-packages .venv\n.\\ .venv\\Scripts\\python.exe -m pip install -e ".[dev]"\nCopy-Item .env.example .env`,
  },
  {
    step: "STEP 2",
    title: "Install website packages",
    code: `cd web\nnpm install\ncd ..`,
  },
  {
    step: "STEP 3",
    title: "Launch UI + API in one command",
    code: `# Starts Web (:3000) & FastAPI (:8000)\n.\\run.ps1`,
  },
  {
    step: "STEP 4",
    title: "Optional: Amber AI MCP server (:8001)",
    code: `python -m app.mcp_server --transport streamable-http --port 8001\n# Or stdio inside Claude Desktop / Cursor / Kaya Amber`,
  },
];

const VALUE_ROWS = [
  {
    task: "Verify machine before bolting",
    manual: "Open 5 PDF folders & walk back to trailer",
    sitelens: "Snap photo -> 3D + CAD check (~2.8 s)",
    result: "Catches wrong-floor CH-4B ($50K+ saved)",
  },
  {
    task: "Check delivery slip at Gate B",
    manual: "Eyeball boxes & sign paper Bill of Lading",
    sitelens: "Photo or PDF slip -> line-by-line open diff",
    result: "Flags -2 LUG-KIT-400A before truck leaves",
  },
  {
    task: "Morning walk voice notes",
    manual: "Typed days later; personal numbers leaked",
    sitelens: "Diarized offline Whisper + NER PII scrub",
    result: "0 leaked contacts; pauses on LP-2A vs 2B",
  },
  {
    task: "Unknown or blurry photo",
    manual: "Regular chatbots guess a wrong PO",
    sitelens: "Stops below 0.78 confidence -> PM review",
    result: "0% false matches across stress suite",
  },
];

const MCP_TOOLS = [
  {
    tool: "verify_site_equipment",
    input: "project_id, image_path_or_b64, observed_zone_hint?, qr_text?",
    output: "WRONG_LOCATION_CRITICAL / VERIFIED_MATCH / SPEC_MISMATCH / AMBIGUOUS_HANDOFF + pins",
  },
  {
    tool: "reconcile_gate_delivery",
    input: "project_id, slip_image_path_or_b64, po_number_hint?, driver_id?",
    output: "SHORT_SHIPMENT_HOLD / WRONG_ITEM_HOLD / DELIVERY_COMPLETE + diff table",
  },
  {
    tool: "process_site_walk_audio",
    input: "project_id, audio_path_or_b64, speaker_role?",
    output: "CONTAINS_AMBIGUITIES_REVIEW / ACTIONS_EXTRACTED + [mm:ss] speaker deltas",
  },
  {
    tool: "locate_material",
    input: "project_id, query_tag_or_serial",
    output: "LOCATED / UNMATCHED_FLAG + storage rack bay, zone context & 3D route",
  },
  {
    tool: "get_zone_context",
    input: "project_id, zone_id",
    output: "Staged materials, expected deliveries, schedule float & sibling sheet zones",
  },
  {
    tool: "resolve_human_handoff",
    input: "handoff_id, selected_entity_id, decision, idempotency_key",
    output: "HANDOFF_RESOLVED receipt with duplicate-click lock",
  },
  {
    tool: "list_projects",
    input: "none",
    output: "Indexed SQLite projects with zone counts, PO counts & open handoffs",
  },
];

const DOCS_FAQS = [
  {
    q: "What happens if a crew scans equipment that is not in the active jobsite's POs?",
    a: "SiteLens never guesses or invents a matching PO line. It stops cleanly with an UNMATCHED_FLAG review card so the PM can verify the delivery or scope. If a new change order or project isn't indexed yet, open Registry -> Import project -> Quick-add jobsite form to register the tag and target room in 15 seconds.",
  },
  {
    q: "Do worker faces or phone numbers ever leave the site in local mode?",
    a: "No. In default local mode ($0.00/run), OpenCV YuNet ONNX + Haar cascades blur faces, image metadata is stripped, and spaCy NER + regex replace names and phone numbers with role tokens locally before anything touches SQLite.",
  },
  {
    q: "How do OCR, 3D BIM, MCP, and the 0.78 Safety Gate work together on site?",
    a: "OCR reads serials, tags, and packing-slip counts straight off dirty metal plates or paper receipts. IFC4 BIM & 2D CAD map where that asset physically belongs across building floors. MCP connects those exact checks directly to Kaya Amber in the office. And the 0.78 Safety Gate ensures anything blurry, illegible, or tied stops and asks a superintendent instead of guessing.",
  },
  {
    q: "Can teams use real vendor PDF submittals and existing 3D BIM (.ifc) models?",
    a: "Yes. Inside /workbench, open Registry -> Import project and upload any submittal .pdf via Parse submittal .pdf (parsed offline with IBM docling-parse into CSI division, tags, and voltage/tonnage specs), or open the 3D BIM (.ifc) tab to inspect a live generated IFC4 model or upload your own .ifc file.",
  },
];

export default function DocsPage() {
  const [activeScene, setActiveScene] = useState(0);
  const [autoPlay, setAutoPlay] = useState(true);
  const [inspectorTab, setInspectorTab] = useState<keyof typeof INSPECTOR_PRESETS>("photo");
  const [selectedClue, setSelectedClue] = useState(0);
  const [openReceiptStep, setOpenReceiptStep] = useState<string | null>(STORY_RECEIPTS[0]!.step);
  const [copiedCard, setCopiedCard] = useState<string | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  useEffect(() => {
    if (!autoPlay) return;
    const timer = window.setInterval(() => {
      setActiveScene((prev) => (prev + 1) % STAGE_SCENES.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [autoPlay]);

  const currentScene = STAGE_SCENES[activeScene] ?? STAGE_SCENES[0]!;
  const currentInspector = INSPECTOR_PRESETS[inspectorTab];

  async function handleCopySetup(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCard(id);
      window.setTimeout(() => setCopiedCard(null), 1800);
    } catch {
      // Clipboard blocked in non-HTTPS test contexts
    }
  }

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
        {/* 1. Ovio-inspired Opener Hero */}
        <section className="co-desk border-b border-sl-hairline py-12 sm:py-16">
          <div className="max-w-[1220px] mx-auto px-4 sm:px-8 space-y-6">
            <div className="space-y-4 max-w-4xl">
              <h1 className="font-display font-semibold text-4xl sm:text-5xl lg:text-[54px] tracking-[-0.03em] leading-[1.04] text-sl-ink">
                How teams and Amber use SiteLens.
              </h1>
              <p className="text-[17px] text-sl-secondary leading-[1.6] max-w-[60ch]">
                On mission-critical builds, teams lose weeks and $50,000+ to avoidable field errors — a chiller bolted on the wrong floor, a short truck signed at Gate B, or a morning walkdown change never logged. See how SiteLens turns field photos, PDF slips, and voice memos into cited crew holds and verified receipts Amber can act on immediately.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/workbench"
                className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 co-btn-ink text-sm font-medium whitespace-nowrap"
              >
                Open live workbench
                <ArrowUpRight className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              </Link>
              <a
                href="#setup"
                className="text-xs font-medium text-sl-secondary hover:text-sl-ink underline underline-offset-4 px-2"
              >
                Jump to 2-minute setup &darr;
              </a>
            </div>
          </div>
        </section>

        {/* 2. Substrate-Friction Interactive 6-Scene Story Stage */}
        <section className="max-w-[1220px] mx-auto px-4 sm:px-8 py-14 sm:py-16 space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1.5 max-w-[60ch]">
              <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-sl-brand">
                — On the Job Site / From Crane Pad to Signed Receipt
              </div>
              <h2 className="font-display font-semibold text-3xl sm:text-[36px] tracking-[-0.025em] leading-[1.1] text-sl-ink">
                Trace how one 3-second field check stops a $50K+ mistake.
              </h2>
              <p className="text-sm text-sl-secondary leading-relaxed">
                Step through each stage below to see how SiteLens protects worker privacy, refuses to guess on glare, and catches a wrong-floor chiller before anchors are torqued.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAutoPlay((v) => !v)}
              className="min-h-[36px] px-3 py-1.5 co-btn-card inline-flex items-center gap-1.5 text-xs font-medium text-sl-ink"
            >
              {autoPlay ? (
                <>
                  <Pause className="w-3.5 h-3.5 text-sl-brand" aria-hidden="true" />
                  <span>Pause reel</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 text-sl-brand" aria-hidden="true" />
                  <span>Auto-step scenes</span>
                </>
              )}
            </button>
          </div>

          <div className="rounded-card border border-sl-hairline-strong bg-sl-surface overflow-hidden shadow-[var(--cast-stock)]">
            {/* 6-Tab Rail */}
            <div
              role="tablist"
              aria-label="Walkthrough story scenes"
              className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-sl-hairline border-b border-sl-hairline bg-sl-recessed"
            >
              {STAGE_SCENES.map((scene, idx) => {
                const selected = idx === activeScene;
                return (
                  <button
                    key={scene.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => {
                      setAutoPlay(false);
                      setActiveScene(idx);
                    }}
                    className={`px-3 py-3 text-left text-[11px] font-semibold tracking-wide transition-colors ${
                      selected
                        ? "bg-sl-brand-tint text-sl-brand border-b-2 border-sl-brand"
                        : "text-sl-secondary hover:text-sl-ink hover:bg-sl-surface"
                    }`}
                  >
                    {scene.tab}
                  </button>
                );
              })}
            </div>

            {/* Dotted Stationery Focal Card */}
            <div className="p-6 sm:p-12 bg-[radial-gradient(#d5d1c6_1px,transparent_1px)] [background-size:18px_18px] bg-[#FAF8F3] flex items-center justify-center min-h-[270px]">
              <div className="max-w-xl w-full rounded-card border border-sl-hairline-strong bg-sl-surface p-6 sm:p-7 shadow-[var(--cast-stock)] space-y-3">
                <div className="text-[11px] font-mono font-semibold uppercase tracking-wider text-sl-mute">
                  {currentScene.kicker}
                </div>
                <h3 className="font-display text-2xl font-semibold text-sl-ink leading-snug">
                  {currentScene.headline}
                </h3>
                <p className="text-sm text-sl-secondary leading-relaxed">
                  {currentScene.body}
                </p>
                <div className="pt-1 flex items-center justify-between gap-2">
                  <span className="inline-block px-2.5 py-1 rounded-stock bg-sl-brand text-white text-[11px] font-bold tracking-wide">
                    {currentScene.badge}
                  </span>
                  <span className="text-[11px] font-mono text-sl-mute">
                    Scene {activeScene + 1} / {STAGE_SCENES.length}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Ovio-inspired 5-Step Pipeline Rail */}
        <section className="border-t border-b border-sl-hairline bg-sl-recessed py-14 sm:py-16">
          <div className="max-w-[1220px] mx-auto px-4 sm:px-8 space-y-8">
            <div className="space-y-1.5 max-w-[58ch]">
              <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-sl-brand">
                — Architecture Pipeline
              </div>
              <h2 className="font-display font-semibold text-3xl sm:text-[34px] tracking-[-0.025em] text-sl-ink">
                How SiteLens turns site captures into verified action
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              {PIPELINE_STEPS.map((st, idx) => (
                <div
                  key={st.n}
                  className={`rounded-card p-5 border space-y-2.5 ${
                    st.active
                      ? "bg-sl-surface border-sl-brand/45 shadow-sm"
                      : "bg-sl-surface/90 border-sl-hairline-strong"
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-mono text-sl-mute">
                    <span className="font-semibold text-sl-brand">{st.n}</span>
                    {idx === 0 && <Eye className="w-3.5 h-3.5 text-sl-secondary" aria-hidden="true" />}
                    {idx === 1 && <ShieldCheck className="w-3.5 h-3.5 text-sl-secondary" aria-hidden="true" />}
                    {idx === 2 && <FileText className="w-3.5 h-3.5 text-sl-brand" aria-hidden="true" />}
                    {idx === 3 && <Database className="w-3.5 h-3.5 text-sl-brand" aria-hidden="true" />}
                    {idx === 4 && <Mic className="w-3.5 h-3.5 text-sl-secondary" aria-hidden="true" />}
                  </div>
                  <h3 className="font-display text-base font-semibold text-sl-ink">{st.title}</h3>
                  <p className="text-xs text-sl-secondary leading-relaxed">{st.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 4. Ovio-inspired 3-Column Interactive Evidence Inspector */}
        <section className="max-w-[1220px] mx-auto px-4 sm:px-8 py-14 sm:py-16 space-y-7">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1.5 max-w-[58ch]">
              <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-sl-brand">
                — Why Generic AI Fails Under a Waiting Crane
              </div>
              <h2 className="font-display font-semibold text-3xl sm:text-[34px] tracking-[-0.025em] text-sl-ink">
                Why ordinary chatbots guess wrong on site — and how SiteLens proves every answer
              </h2>
            </div>

            <div className="inline-flex rounded-stock border border-sl-hairline-strong bg-sl-recessed p-1 gap-1">
              {(Object.keys(INSPECTOR_PRESETS) as Array<keyof typeof INSPECTOR_PRESETS>).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setInspectorTab(key);
                    setSelectedClue(0);
                  }}
                  className={`px-3 py-1.5 rounded-stock text-xs font-medium transition-colors ${
                    inspectorTab === key
                      ? "bg-sl-cmd text-white"
                      : "text-sl-secondary hover:text-sl-ink"
                  }`}
                >
                  {INSPECTOR_PRESETS[key].label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* Col 1: Raw Capture */}
            <div className="lg:col-span-5 co-stock p-5 space-y-3">
              <div className="text-[11px] font-mono uppercase tracking-wider text-sl-mute border-b border-sl-hairline pb-2">
                01 · What arrived from the site
              </div>
              <div className="text-xs font-semibold text-sl-ink font-mono">
                {currentInspector.sourceTitle}
              </div>
              <pre className="rounded-inner bg-sl-recessed border border-sl-hairline p-3.5 text-xs font-mono text-sl-ink leading-relaxed overflow-x-auto whitespace-pre-wrap">
                {currentInspector.rawText.join("\n")}
              </pre>
            </div>

            {/* Col 2: Extracted Facts */}
            <div className="lg:col-span-3 co-stock p-5 space-y-3">
              <div className="text-[11px] font-mono uppercase tracking-wider text-sl-mute border-b border-sl-hairline pb-2">
                02 · Extracted clues
              </div>
              <div className="space-y-2">
                {currentInspector.clues.map((c, idx) => (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() => setSelectedClue(idx)}
                    className={`w-full text-left rounded-inner border px-3 py-2 flex items-center justify-between gap-2 transition-colors ${
                      selectedClue === idx
                        ? "border-sl-brand bg-sl-brand-tint"
                        : "border-sl-hairline bg-sl-recessed hover:border-sl-hairline-strong"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-semibold text-sl-ink truncate">{c.key}</div>
                      <div className="text-[11px] text-sl-secondary">{c.role}</div>
                    </div>
                    <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-stock bg-sl-surface border border-sl-hairline text-sl-brand shrink-0">
                      {c.tag}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Col 3: Naive Guess vs SiteLens Proof */}
            <div className="lg:col-span-4 co-stock p-5 space-y-3">
              <div className="text-[11px] font-mono uppercase tracking-wider text-sl-mute border-b border-sl-hairline pb-2">
                03 · Decision comparison
              </div>
              <div className="rounded-inner border border-sl-hold/35 bg-sl-hold-tint p-3.5 space-y-1">
                <div className="text-xs font-semibold text-sl-hold">{currentInspector.badTitle}</div>
                <p className="text-xs text-sl-secondary leading-relaxed">{currentInspector.badBody}</p>
              </div>
              <div className="rounded-inner border border-[#2E7D32]/35 bg-[#E8F5E9]/70 p-3.5 space-y-1">
                <div className="text-xs font-semibold text-[#1B5E20]">{currentInspector.goodTitle}</div>
                <p className="text-xs text-sl-ink leading-relaxed">{currentInspector.goodBody}</p>
              </div>
            </div>
          </div>
        </section>

        {/* 5. Substrate-Friction Story Walkthrough + Clickable Receipts */}
        <section className="border-t border-sl-hairline bg-sl-recessed py-14 sm:py-16">
          <div className="max-w-[960px] mx-auto px-4 sm:px-8 space-y-10">
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-sl-brand">
                — Four Real Workflows With Verbatim Receipts
              </div>
              <h2 className="font-display font-semibold text-3xl sm:text-[34px] tracking-[-0.025em] text-sl-ink">
                Every workflow, step by step
              </h2>
            </div>

            <div className="space-y-8">
              {STORY_RECEIPTS.map((item) => {
                const isOpen = openReceiptStep === item.step;
                return (
                  <article key={item.step} className="co-stock p-5 sm:p-7 space-y-3 min-w-0 overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-sl-brand">
                        — {item.step}
                      </span>
                      <span className="text-xs font-mono bg-sl-recessed border border-sl-hairline px-2 py-0.5 rounded-stock text-sl-secondary">
                        {item.tool}
                      </span>
                    </div>
                    <h3 className="font-display text-2xl font-semibold text-sl-ink">{item.title}</h3>
                    <p className="text-sm text-sl-secondary leading-relaxed">{item.summary}</p>

                    <button
                      type="button"
                      onClick={() => setOpenReceiptStep(isOpen ? null : item.step)}
                      aria-expanded={isOpen}
                      className="w-full min-w-0 rounded-inner border border-sl-hairline-strong bg-sl-recessed px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-left hover:bg-sl-surface transition-colors overflow-hidden"
                    >
                      <code className="text-xs font-mono text-sl-ink break-all min-w-0 flex-1">
                        &#9656; {item.command}
                      </code>
                      <span className="text-[10px] font-mono uppercase tracking-wider text-sl-mute shrink-0">
                        RECEIPT · {isOpen ? "HIDE" : "CLICK"}
                      </span>
                    </button>

                    {isOpen && (
                      <pre className="rounded-inner bg-sl-cmd text-white p-4 text-xs font-mono leading-relaxed overflow-x-auto">
                        {item.receipt}
                      </pre>
                    )}
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* 6. Ovio-inspired 2x2 Setup Grid */}
        <section id="setup" className="max-w-[1220px] mx-auto px-4 sm:px-8 py-14 sm:py-16 space-y-7">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-sl-brand">
                — Quick Local Setup · 2 Minutes
              </div>
              <h2 className="font-display font-semibold text-3xl sm:text-[34px] tracking-[-0.025em] text-sl-ink">
                Run SiteLens directly on your machine
              </h2>
            </div>
            <span className="text-xs text-sl-mute font-mono">Windows PowerShell, macOS/Linux, or Docker</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {SETUP_CARDS.map((card) => (
              <div key={card.step} className="co-stock p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-mono font-semibold text-sl-brand">{card.step}</div>
                    <div className="font-display text-base font-semibold text-sl-ink">{card.title}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopySetup(card.step, card.code)}
                    className="min-h-[34px] px-2.5 py-1 co-btn-card inline-flex items-center gap-1.5 text-xs text-sl-secondary"
                  >
                    {copiedCard === card.step ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#2E7D32]" aria-hidden="true" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="rounded-inner bg-sl-recessed border border-sl-hairline p-3.5 text-xs font-mono text-sl-ink overflow-x-auto leading-relaxed">
                  {card.code}
                </pre>
              </div>
            ))}
          </div>
        </section>

        {/* 7. Ovio-inspired Value Table + 2 Reference Site Plates (Matched 16:9 for E2E) */}
        <section className="border-t border-sl-hairline bg-sl-recessed py-14 sm:py-16">
          <div className="max-w-[1220px] mx-auto px-4 sm:px-8 space-y-12">
            <div className="space-y-6">
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-sl-brand">
                  — Measured Impact
                </div>
                <h2 className="font-display font-semibold text-3xl sm:text-[34px] tracking-[-0.025em] text-sl-ink">
                  Manual guesswork vs. grounded site verification
                </h2>
              </div>

              <div className="co-stock overflow-x-auto">
                <table className="w-full text-left text-sm border-collapse">
                  <thead>
                    <tr className="border-b border-sl-hairline-strong bg-sl-recessed text-[11px] font-mono uppercase tracking-wider text-sl-mute">
                      <th scope="col" className="py-3 px-4">Jobsite Task</th>
                      <th scope="col" className="py-3 px-4">Old Manual Way</th>
                      <th scope="col" className="py-3 px-4">With SiteLens</th>
                      <th scope="col" className="py-3 px-4">Verified Proof</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sl-hairline bg-sl-surface text-xs">
                    {VALUE_ROWS.map((row) => (
                      <tr key={row.task}>
                        <td className="py-3 px-4 font-semibold text-sl-ink">{row.task}</td>
                        <td className="py-3 px-4 text-sl-secondary">{row.manual}</td>
                        <td className="py-3 px-4 font-medium text-sl-ink">{row.sitelens}</td>
                        <td className="py-3 px-4 text-sl-brand font-medium">{row.result}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="space-y-6">
              <div className="space-y-1.5 max-w-[58ch]">
                <h3 className="font-display font-semibold text-2xl text-sl-ink">
                  Built for real multi-sector construction sites
                </h3>
                <p className="text-sm text-sl-secondary">
                  SiteLens ships ready for hyperscale data centers (Project Horizon), semiconductor cleanrooms (Aurora Semi), airport terminals (Meridian Aero), and ICU wings (Sahyadri Medical) — plus 15-second onboarding for any new project.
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
            </div>
          </div>
        </section>

        {/* 8. Amber MCP & REST Technical Contract */}
        <section className="border-t border-sl-cmd-border bg-sl-cmd text-white py-14 sm:py-16">
          <div className="max-w-[1220px] mx-auto px-4 sm:px-8 space-y-8">
            <div className="space-y-2 max-w-[58ch]">
              <div className="inline-flex items-center gap-2 text-xs font-mono text-sl-brand-bright">
                <Terminal className="w-3.5 h-3.5" aria-hidden="true" />
                <span>AMBER AI AGENT CONTRACT</span>
              </div>
              <h2 className="font-display font-semibold text-3xl sm:text-[34px] tracking-[-0.025em] text-white">
                Connecting Kaya Amber over MCP &amp; REST
              </h2>
              <p className="text-sm text-sl-cmd-mute leading-relaxed">
                All seven SiteLens MCP tools run headlessly over <code className="font-mono text-white">stdio</code> or <code className="font-mono text-white">streamable-http</code> (:8001/mcp) against the exact same database as our website.
              </p>
            </div>

            <div className="co-stock overflow-x-auto">
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="border-b border-sl-hairline-strong bg-sl-recessed text-xs font-semibold text-sl-ink">
                    <th scope="col" className="py-3 px-4">MCP tool</th>
                    <th scope="col" className="py-3 px-4">Arguments</th>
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

            <div className="rounded-card border border-sl-cmd-border bg-[#1D1C1A] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs text-sl-cmd-mute">
              <div><code className="text-white font-mono">GET /api/v1/health</code> — readiness &amp; project count</div>
              <div><code className="text-white font-mono">POST /api/v1/verify-equipment(/upload)</code> — photo vs. PO &amp; CAD</div>
              <div><code className="text-white font-mono">POST /api/v1/reconcile-delivery(/upload)</code> — image or PDF slip</div>
              <div><code className="text-white font-mono">POST /api/v1/process-site-walk(/upload)</code> — audio &amp; diarization</div>
              <div><code className="text-white font-mono">GET /api/v1/locate-material</code> — warehouse racks &amp; 3D path</div>
              <div><code className="text-white font-mono">GET /api/v1/project/&#123;id&#125;/bim.ifc</code> — live IFC4 3D twin</div>
              <div><code className="text-white font-mono">POST /api/v1/bim/inspect</code> — inspect uploaded .ifc geometry</div>
              <div><code className="text-white font-mono">POST /api/v1/submittals/parse</code> — offline docling-parse PDFs</div>
              <div><code className="text-white font-mono">POST /api/v1/resolve-handoff</code> — idempotent confirm/reject</div>
            </div>
          </div>
        </section>

        {/* 9. FAQ Accordion */}
        <section className="max-w-[960px] mx-auto px-4 sm:px-8 py-14 sm:py-16 space-y-6">
          <div className="space-y-1.5 text-center">
            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-sl-brand">
              Help &amp; Answers
            </div>
            <h2 className="font-display font-semibold text-3xl text-sl-ink">
              Frequently asked questions
            </h2>
          </div>

          <div className="space-y-2.5">
            {DOCS_FAQS.map((item, idx) => {
              const open = openFaq === idx;
              return (
                <div key={item.q} className="co-stock overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(open ? null : idx)}
                    aria-expanded={open}
                    className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 text-sm font-semibold text-sl-ink hover:bg-sl-recessed transition-colors"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-sl-mute shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
                      aria-hidden="true"
                    />
                  </button>
                  {open && (
                    <div className="px-5 pb-4 text-sm text-sl-secondary leading-relaxed border-t border-sl-hairline pt-3">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="border-t border-sl-hairline bg-sl-recessed text-sl-secondary py-10 px-4 sm:px-8">
        <div className="max-w-[1220px] mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-6 text-xs">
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
              Home
            </Link>
            <Link href="/workbench" className="min-h-[32px] inline-flex items-center hover:text-sl-ink hover:underline whitespace-nowrap transition-colors">
              Workbench
            </Link>
            <Link href="/pitch" className="min-h-[32px] inline-flex items-center hover:text-sl-ink hover:underline whitespace-nowrap transition-colors">
              Pitch Deck
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
