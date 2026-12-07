"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, ArrowUpRight, Download } from "lucide-react";
import { NavBar } from "@/components/ui/nav";

const SLIDES = 9;

const NAV_ITEMS = [
  { label: "Workflows", href: "/#specification" },
  { label: "Guarantees", href: "/#architecture" },
  { label: "Docs", href: "/docs" },
  { label: "Pitch", href: "/pitch" },
  { label: "FAQ", href: "/#faq" },
];

const GIVE_PILLS = [
  "Nameplate Photo or QR",
  "Gate Packing Slip (Photo / PDF)",
  "Walkdown Memo (.wav / .mp3)",
  "Submittals & Drawings (.pdf / .ifc)",
];

const SEVEN_BEATS = [
  {
    n: "01",
    title: "Field Phone",
    body: "Crew snaps plate, slip, or records memo.",
    highlight: false,
    out: false,
  },
  {
    n: "02",
    title: "Privacy Shield",
    body: "YuNet blurs faces, strips EXIF, scrubs PII.",
    highlight: true,
    out: false,
  },
  {
    n: "03",
    title: "Offline Readers",
    body: "RapidOCR glare fix, docling PDF, Whisper.",
    highlight: true,
    out: false,
  },
  {
    n: "04",
    title: "SQLite Truth",
    body: "Cross-check serial, specs, qty & PO line.",
    highlight: false,
    out: false,
  },
  {
    n: "05",
    title: "3D + 2D Twin",
    body: "Pin observed zone vs CAD & IFC4 BIM.",
    highlight: false,
    out: false,
  },
  {
    n: "06",
    title: "Stop Gate",
    body: "< 0.78 confidence or tie halts for human.",
    highlight: true,
    out: false,
  },
  {
    n: "07",
    title: "Amber + Crew",
    body: "Verified PO state, Who/When, NCR/OS&D.",
    highlight: false,
    out: true,
  },
];

const AMBER_TOOLS = [
  {
    n: "01",
    name: "verify_site_equipment",
    desc: "Checks nameplate serial, voltage & room against open POs, CAD sheets & IFC4 BIM.",
  },
  {
    n: "02",
    name: "reconcile_gate_delivery",
    desc: "Reads delivery slip photos/PDFs, catches short shipments & drafts OS&D claims.",
  },
  {
    n: "03",
    name: "process_site_walk_audio",
    desc: "Diarizes speakers offline, masks personal names to role badges & logs schedule slips.",
  },
  {
    n: "04",
    name: "locate_material",
    desc: "Finds laydown bay or yard pad plus 3D cross-floor transfer path & 2D CAD sheets.",
  },
  {
    n: "05",
    name: "get_zone_context",
    desc: "Surfaces co-located equipment in the same bay, pending trucks & critical-path float.",
  },
  {
    n: "06",
    name: "resolve_human_handoff",
    desc: "Applies Confirm / Reject atomically with BEGIN IMMEDIATE & idempotency keys.",
  },
  {
    n: "07",
    name: "list_projects",
    desc: "Switches live between Horizon Data Center and newly onboarded .pdf/.ifc jobsites.",
  },
];

const STOP_GATE_STEPS = [
  {
    n: "01",
    title: "Blurry Scan or Tie",
    body: "Sun glare smears a serial label, or two yard racks match PO lines.",
    accent: false,
    out: false,
  },
  {
    n: "02",
    title: "< 0.78 Stop Gate",
    body: "SiteLens refuses to hallucinate a match and freezes the action.",
    accent: true,
    out: false,
  },
  {
    n: "03",
    title: "Human Decision",
    body: "Crew gets Who / When steps and taps Confirm, Reject, or Retake.",
    accent: false,
    out: false,
  },
  {
    n: "04",
    title: "Atomic Proof",
    body: "PO state & SHA-256 audit hash update cleanly once — never double-posted.",
    accent: false,
    out: true,
  },
];

// Ground colors applied strictly INSIDE the framed 16:9 slide card (matching Block-Frame)
const SLIDE_GROUNDS = [
  "#FFFDF5", // 01: Hook / Cover
  "#C0F7FE", // 02: Two daily field failures (tilted cards)
  "#FFDC8B", // 03: The blind spot manifesto
  "#FFFDF5", // 04: Meet SiteLens + Starburst reveal
  "#99E885", // 05: Give this -> Get verified proof
  "#FFFDF5", // 06: One field clue. Seven grounded steps.
  "#FFFDF5", // 07: Every tool Amber calls
  "#C0F7FE", // 08: Stop gate flow + Live site photos
  "#000000", // 09: Dark Block-Frame close
];

export default function PitchPage() {
  const [slide, setSlide] = useState(0);
  const [exportPdfMode, setExportPdfMode] = useState(false);

  const go = useCallback((next: number) => {
    setSlide(Math.max(0, Math.min(SLIDES - 1, next)));
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("export") === "pdf") {
      setExportPdfMode(true);
    }
  }, []);

  useEffect(() => {
    if (exportPdfMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === " ") {
        e.preventDefault();
        go(slide + 1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        go(slide - 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [exportPdfMode, go, slide]);

  const renderSlideBody = (idx: number) => {
    switch (idx) {
      case 0:
        return (
          <div className="relative h-full w-full flex flex-col justify-center items-center px-6 py-8 sm:px-14 bf-dot-grid">
            <div
              aria-hidden="true"
              className="hidden sm:block absolute top-6 left-8 w-10 h-10 bg-[#FE90E8] border-[3px] border-black shadow-[4px_4px_0px_#000] -rotate-12"
            />
            <div
              aria-hidden="true"
              className="hidden sm:block absolute bottom-8 right-10 w-9 h-9 bg-[#99E885] border-[3px] border-black shadow-[4px_4px_0px_#000] rotate-12"
            />
            <div
              aria-hidden="true"
              className="hidden sm:block absolute top-8 right-12 w-7 h-7 bg-[#C0F7FE] border-[3px] border-black shadow-[4px_4px_0px_#000] rotate-6"
            />

            <div className="relative max-w-[980px] w-full bg-white border-[4px] border-black shadow-[8px_8px_0px_#000] p-7 sm:p-10 grid grid-cols-1 md:grid-cols-[1.25fr_0.95fr] gap-7 items-center">
              <div className="hidden md:block absolute -top-4 right-8 bg-[#F7CB46] border-[3px] border-black px-3.5 py-1 bf-mono text-xs font-bold uppercase tracking-[0.06em] shadow-[4px_4px_0px_#000] -rotate-2">
                Built for Kaya Amber · Track 02
              </div>

              <div className="space-y-4">
                <div className="inline-flex items-center gap-2 bg-[#C0F7FE] border-[3px] border-black px-3 py-1 bf-mono text-xs font-bold uppercase tracking-[0.08em] shadow-[3px_3px_0px_#000]">
                  <span className="w-2.5 h-2.5 bg-black inline-block" aria-hidden="true" />
                  <span>01 · ON THE JOBSITE TODAY</span>
                </div>

                <h1 className="bf-display text-3xl sm:text-5xl font-black uppercase tracking-[-0.03em] leading-[0.95] text-black">
                  Amber tracks every PO. I&rsquo;m on the crane deck.
                </h1>

                <p className="text-sm sm:text-base font-medium leading-relaxed text-black">
                  Same 120-ton chiller skid, bolted onto the wrong floor because paper drawings sit
                  in a trailer and short trucks roll out before anyone checks.
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <Link
                    href="/workbench"
                    className="inline-flex items-center gap-2 bg-[#F7CB46] text-black border-[3px] border-black shadow-[4px_4px_0px_#000] px-5 py-2.5 font-bold text-xs sm:text-sm uppercase tracking-wide hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[6px_6px_0px_#000] transition-all"
                  >
                    Open Live Workbench
                    <ArrowUpRight className="w-4 h-4" strokeWidth={2.5} aria-hidden="true" />
                  </Link>
                </div>
              </div>

              <div className="flex flex-col items-center">
                <div className="w-full bg-[#FFDC8B] border-[4px] border-black shadow-[6px_6px_0px_#000] p-2.5 rotate-1">
                  <div className="aspect-[16/10] w-full overflow-hidden border-[3px] border-black">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/images/chiller-bay-warm.jpg"
                      alt="Mechanical penthouse chiller installation bay"
                      width={1376}
                      height={768}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="pt-2 px-1 flex items-center justify-between bf-mono text-[11px] font-bold uppercase">
                    <span>CH-4B · LEVEL 4 PENTHOUSE</span>
                    <span className="bg-black text-white px-2 py-0.5">$50K+ SAVED</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );

      case 1:
        return (
          <div className="relative h-full w-full flex flex-col justify-center px-6 py-7 sm:px-14 bg-[#C0F7FE]">
            <div className="max-w-[1060px] w-full mx-auto space-y-5">
              <div className="space-y-2">
                <span className="inline-block bg-[#FE90E8] border-[3px] border-black px-3.5 py-1 bf-mono text-xs font-bold uppercase tracking-[0.08em] shadow-[3px_3px_0px_#000]">
                  02 · TWO PLACES SCHEDULES BLEED
                </span>
                <h2 className="bf-display text-2xl sm:text-4xl lg:text-[42px] font-black uppercase leading-[0.98] tracking-[-0.03em] text-black">
                  Same chaos at the crane deck and at Receiving Gate B.
                </h2>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-1">
                <article className="bg-white border-[4px] border-black shadow-[8px_8px_0px_#000] p-6 space-y-2.5 -rotate-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="bg-[#F7CB46] border-[2px] border-black px-2.5 py-0.5 bf-mono text-xs font-bold uppercase">
                      Under the crane
                    </span>
                    <span className="bf-mono text-xs font-bold">CH-4B · ROOM 302</span>
                  </div>
                  <h3 className="text-lg sm:text-xl font-black uppercase tracking-tight">
                    The chiller is slung.
                  </h3>
                  <p className="text-sm font-medium leading-relaxed text-black">
                    Then nobody cross-checks six PDF drawings until bolts are torqued on the wrong
                    floor. Re-craning and re-piping wastes weeks and $50,000+.
                  </p>
                </article>

                <article className="bg-white border-[4px] border-black shadow-[8px_8px_0px_#000] p-6 space-y-2.5 rotate-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="bg-[#99E885] border-[2px] border-black px-2.5 py-0.5 bf-mono text-xs font-bold uppercase">
                      At Gate B &amp; walkdowns
                    </span>
                    <span className="bf-mono text-xs font-bold">PO-4422 · WALK MEMO</span>
                  </div>
                  <h3 className="text-lg sm:text-xl font-black uppercase tracking-tight">
                    Truck leaves in 5 minutes.
                  </h3>
                  <p className="text-sm font-medium leading-relaxed text-black">
                    Clerks sign short packing slips while two lug kits are missing, and
                    superintendents voice-note 2-day delays — so Amber never knows in time.
                  </p>
                </article>
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-4 bg-white border-[4px] border-black shadow-[6px_6px_0px_#000] p-3 max-w-[780px] mx-auto rotate-[0.5deg]">
                <div className="w-full sm:w-52 h-24 shrink-0 overflow-hidden border-[3px] border-black">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/images/gate-receiving-daylight.jpg"
                    alt="Gate B receiving yard electrical racks"
                    width={1200}
                    height={896}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="space-y-1 text-left">
                  <div className="bf-mono text-xs font-bold uppercase text-black">
                    Real-world last-mile blind spot
                  </div>
                  <p className="text-xs sm:text-sm font-medium leading-snug text-black">
                    Office tools know what was ordered. Field crews make physical handoffs under
                    glare, noise, and tight schedules without live ground truth.
                  </p>
                </div>
              </div>
            </div>
          </div>
        );

      case 2:
        return (
          <div className="relative h-full w-full flex flex-col justify-center px-6 py-8 sm:px-16 bg-[#FFDC8B]">
            <div className="max-w-[960px] w-full mx-auto space-y-6 text-center">
              <div className="inline-block bg-white border-[3px] border-black shadow-[4px_4px_0px_#000] px-4 py-1.5 bf-mono text-xs font-bold uppercase tracking-[0.08em]">
                03 · WHY GENERIC AI FAILS ON SITE
              </div>

              <div className="relative bg-white border-[4px] border-black shadow-[10px_10px_0px_#000] p-7 sm:p-11">
                <div
                  aria-hidden="true"
                  className="hidden sm:block absolute -bottom-4 -left-4 w-24 h-6 bf-stripe-block -rotate-6"
                />
                <div
                  aria-hidden="true"
                  className="hidden sm:block absolute -top-4 -right-4 w-8 h-8 bg-[#FE90E8] border-[3px] border-black shadow-[3px_3px_0px_#000] rotate-12"
                />
                <h2 className="bf-display text-2xl sm:text-4xl lg:text-[46px] font-black uppercase leading-[1.02] tracking-[-0.03em] text-black">
                  Every major jobsite hits the same blind spot — and generic chatbots guess.
                </h2>
                <p className="mt-5 text-sm sm:text-base font-medium leading-relaxed text-black max-w-[60ch] mx-auto">
                  When glare smears a serial plate, standard VLMs invent a confident answer
                  (&ldquo;Looks like Trane CH-3A, install in Room 302&rdquo;). On steel and
                  concrete, one fabricated confidence score creates real rework.
                </p>
              </div>
            </div>
          </div>
        );

      case 3:
        return (
          <div className="relative h-full w-full flex flex-col justify-center items-center px-6 py-8 sm:px-14 bf-dot-grid text-center">
            <div className="max-w-[920px] w-full space-y-6 flex flex-col items-center">
              <p className="bf-mono text-xs sm:text-sm font-bold uppercase tracking-[0.12em] bg-[#C0F7FE] border-[3px] border-black px-4 py-1 shadow-[3px_3px_0px_#000]">
                04 · THAT&rsquo;S WHY WE BUILT
              </p>

              <div className="relative inline-flex items-center justify-center px-10 py-6 sm:px-14 sm:py-8">
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-3 text-xl font-black text-black"
                >
                  ★
                </span>
                <span
                  aria-hidden="true"
                  className="absolute top-1 right-2 text-2xl font-black text-[#FE90E8] [text-shadow:2px_2px_0_#000]"
                >
                  ✦
                </span>
                <span
                  aria-hidden="true"
                  className="absolute bottom-1 left-2 text-lg font-black text-[#99E885] [text-shadow:2px_2px_0_#000]"
                >
                  ✧
                </span>
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 right-4 text-xl font-black text-[#F7CB46] [text-shadow:2px_2px_0_#000]"
                >
                  ★
                </span>

                <div className="bg-white border-[4px] border-black shadow-[10px_10px_0px_#F7CB46] px-8 py-5 sm:px-14 sm:py-7">
                  <h2 className="bf-display text-5xl sm:text-7xl font-black uppercase tracking-[-0.04em] leading-none text-black">
                    SiteLens
                  </h2>
                </div>
              </div>

              <div className="bg-white border-[4px] border-black shadow-[6px_6px_0px_#000] px-6 py-5 max-w-[660px] space-y-2">
                <p className="text-base sm:text-lg font-bold text-black">
                  SiteLens is Amber&rsquo;s physical eyes on the jobsite.
                </p>
                <p className="text-sm font-medium text-black leading-relaxed">
                  It verifies photos, gate slips, walkdown memos, and CAD/BIM zones strictly against
                  your active site&rsquo;s SQLite truth — and halts whenever confidence drops below{" "}
                  <strong>0.78</strong>.
                </p>
              </div>
            </div>
          </div>
        );

      case 4:
        return (
          <div className="relative h-full w-full flex flex-col justify-center px-6 py-8 sm:px-14 bg-[#99E885]">
            <div className="max-w-[1040px] w-full mx-auto space-y-6">
              <div className="space-y-2">
                <span className="inline-block bg-white border-[3px] border-black px-3.5 py-1 bf-mono text-xs font-bold uppercase tracking-[0.08em] shadow-[3px_3px_0px_#000]">
                  05 · ZERO-FRICTION BRIEF
                </span>
                <h2 className="bf-display text-2xl sm:text-4xl font-black uppercase leading-[0.98] tracking-[-0.03em] text-black">
                  Give this on a phone. Get grounded proof.
                </h2>
              </div>

              <div className="flex flex-col md:flex-row items-center justify-center gap-6 pt-2">
                <ul className="space-y-3 w-full md:w-[340px]">
                  {GIVE_PILLS.map((label, i) => {
                    const colors = ["#C0F7FE", "#FE90E8", "#FFDC8B", "#FFFFFF"];
                    return (
                      <li
                        key={label}
                        className="border-[4px] border-black shadow-[5px_5px_0px_#000] px-5 py-3.5 font-extrabold text-sm sm:text-base uppercase tracking-tight text-black"
                        style={{ backgroundColor: colors[i] }}
                      >
                        {label}
                      </li>
                    );
                  })}
                </ul>

                <div className="bg-[#F7CB46] border-[4px] border-black shadow-[5px_5px_0px_#000] w-14 h-14 shrink-0 flex items-center justify-center text-2xl font-black">
                  →
                </div>

                <div className="w-full md:flex-1 max-w-[440px] bg-black text-white border-[4px] border-black shadow-[10px_10px_0px_#F7CB46] p-7 space-y-3.5 rotate-1">
                  <span className="inline-block bg-[#99E885] text-black border-[2px] border-white px-2.5 py-0.5 bf-mono text-[11px] font-bold uppercase">
                    Verified Verdict · $0.00 Offline
                  </span>
                  <h3 className="bf-display text-2xl sm:text-3xl font-black uppercase leading-tight text-white">
                    Exact PO Match or Safe Stop
                  </h3>
                  <p className="text-sm text-[#FFFDF5] leading-relaxed font-medium">
                    Exact PO &amp; line · 2D CAD sheet + 3D BIM pin · Who / When / Next steps ·
                    One-click NCR &amp; OS&amp;D shortage report · SHA-256 audit hash.
                  </p>
                </div>
              </div>
            </div>
          </div>
        );

      case 5:
        return (
          <div className="relative h-full w-full flex flex-col justify-center px-6 py-8 sm:px-12 bg-[#FFFDF5]">
            <div className="max-w-[1140px] w-full mx-auto space-y-6">
              <div className="space-y-2">
                <span className="inline-block bg-[#F7CB46] border-[3px] border-black px-3.5 py-1 bf-mono text-xs font-bold uppercase tracking-[0.08em] shadow-[3px_3px_0px_#000]">
                  06 · HOW IT WORKS END-TO-END
                </span>
                <h2 className="bf-display text-2xl sm:text-4xl font-black uppercase leading-[0.98] tracking-[-0.03em] text-black">
                  One field clue. Seven grounded steps.
                </h2>
              </div>

              <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2.5 items-stretch pt-2">
                {SEVEN_BEATS.map((step, idx) => (
                  <li key={step.n} className="relative flex items-stretch gap-1.5">
                    <div
                      className={`flex-1 flex flex-col justify-between border-[3px] border-black p-3.5 shadow-[4px_4px_0px_#000] ${
                        step.out
                          ? "bg-black text-white shadow-[5px_5px_0px_#F7CB46]"
                          : step.highlight
                            ? "bg-[#C0F7FE] text-black"
                            : "bg-white text-black"
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span
                            className={`bf-mono text-xs font-black px-1.5 py-0.5 border-[2px] border-black ${
                              step.out ? "bg-[#F7CB46] text-black border-white" : "bg-[#F7CB46]"
                            }`}
                          >
                            {step.n}
                          </span>
                        </div>
                        <h3 className="text-sm font-black uppercase tracking-tight leading-tight pt-1">
                          {step.title}
                        </h3>
                        <p
                          className={`text-xs font-medium leading-snug ${
                            step.out ? "text-[#FFFDF5]" : "text-black"
                          }`}
                        >
                          {step.body}
                        </p>
                      </div>
                    </div>
                    {idx < SEVEN_BEATS.length - 1 ? (
                      <span
                        aria-hidden="true"
                        className="hidden lg:flex items-center font-black text-base text-black shrink-0"
                      >
                        →
                      </span>
                    ) : null}
                  </li>
                ))}
              </ol>
            </div>
          </div>
        );

      case 6:
        return (
          <div className="relative h-full w-full flex flex-col justify-center px-6 py-7 sm:px-14 bg-[#FFFDF5]">
            <div className="max-w-[1080px] w-full mx-auto space-y-5">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="space-y-2">
                  <span className="inline-block bg-[#FE90E8] border-[3px] border-black px-3.5 py-1 bf-mono text-xs font-bold uppercase tracking-[0.08em] shadow-[3px_3px_0px_#000]">
                    07 · KAYA AMBER MCP SERVER (:8001 / STDIO)
                  </span>
                  <h2 className="bf-display text-2xl sm:text-4xl font-black uppercase leading-[0.98] tracking-[-0.03em] text-black">
                    Every live tool Amber calls.
                  </h2>
                </div>
                <span className="bg-[#99E885] border-[3px] border-black px-3 py-1 bf-mono text-xs font-bold uppercase shadow-[3px_3px_0px_#000]">
                  7 MCP TOOLS · SHARED SQLITE TRUTH
                </span>
              </div>

              <ul className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {AMBER_TOOLS.map((tool, index) => (
                  <li
                    key={tool.name}
                    className={`flex items-start gap-3 bg-white border-[3px] border-black shadow-[4px_4px_0px_#000] p-3.5 ${
                      index === AMBER_TOOLS.length - 1 ? "md:col-span-2" : ""
                    }`}
                  >
                    <span className="bg-[#F7CB46] border-[2px] border-black px-2 py-0.5 bf-mono text-xs font-black shrink-0">
                      {tool.n}
                    </span>
                    <div className="space-y-0.5">
                      <code className="bf-mono text-xs sm:text-sm font-bold text-black">
                        {tool.name}
                      </code>
                      <p className="text-xs font-medium text-black leading-snug">{tool.desc}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        );

      case 7:
        return (
          <div className="relative h-full w-full flex flex-col justify-center px-6 py-6 sm:px-14 bg-[#C0F7FE]">
            <div className="max-w-[1080px] w-full mx-auto space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="space-y-1.5">
                  <span className="inline-block bg-white border-[3px] border-black px-3.5 py-1 bf-mono text-xs font-bold uppercase tracking-[0.08em] shadow-[3px_3px_0px_#000]">
                    08 · SAFETY STOP GATE &amp; FIELD PROOF
                  </span>
                  <h2 className="bf-display text-2xl sm:text-4xl font-black uppercase leading-[0.98] tracking-[-0.03em] text-black">
                    Confidence &lt; 0.78 stops the rigging.
                  </h2>
                </div>
                <div className="flex flex-wrap gap-2">
                  <span className="bg-[#99E885] border-[3px] border-black px-2.5 py-1 bf-mono text-[11px] font-bold uppercase shadow-[3px_3px_0px_#000]">
                    0.0% False Positives
                  </span>
                  <span className="bg-[#F7CB46] border-[3px] border-black px-2.5 py-1 bf-mono text-[11px] font-bold uppercase shadow-[3px_3px_0px_#000]">
                    62+17 Verified Specs
                  </span>
                </div>
              </div>

              <ol className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                {STOP_GATE_STEPS.map((s, idx) => (
                  <li key={s.n} className="relative flex items-stretch gap-1.5">
                    <div
                      className={`flex-1 border-[3px] border-black p-3 shadow-[4px_4px_0px_#000] space-y-1 ${
                        s.out
                          ? "bg-black text-white shadow-[4px_4px_0px_#F7CB46]"
                          : s.accent
                            ? "bg-[#FE90E8] text-black"
                            : "bg-white text-black"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`bf-mono text-[11px] font-black px-1.5 py-0.5 border-[2px] border-black ${
                            s.out ? "bg-[#F7CB46] text-black border-white" : "bg-[#FFDC8B]"
                          }`}
                        >
                          {s.n}
                        </span>
                      </div>
                      <div className="text-xs font-black uppercase tracking-tight">{s.title}</div>
                      <p
                        className={`text-[11px] font-medium leading-snug ${
                          s.out ? "text-[#FFFDF5]" : "text-black"
                        }`}
                      >
                        {s.body}
                      </p>
                    </div>
                    {idx < STOP_GATE_STEPS.length - 1 ? (
                      <span
                        aria-hidden="true"
                        className="hidden sm:flex items-center font-black text-sm text-black shrink-0"
                      >
                        →
                      </span>
                    ) : null}
                  </li>
                ))}
              </ol>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <figure
                  data-slot="pitch-chiller"
                  data-alt="Mechanical penthouse chiller bay under verification"
                  className="bg-white border-[4px] border-black shadow-[6px_6px_0px_#000] overflow-hidden"
                >
                  <div className="aspect-[16/8] w-full overflow-hidden border-b-[3px] border-black">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/images/chiller-bay-warm.jpg"
                      alt="Level 4 mechanical penthouse chiller bay"
                      width={1376}
                      height={768}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <figcaption className="px-3.5 py-1.5 bf-mono text-[11px] font-bold uppercase tracking-[0.04em] bg-[#FFDC8B]">
                    SHEET M-401 · LEVEL 4 PENTHOUSE TARGET BAY (CH-4B HOLD PREVENTED)
                  </figcaption>
                </figure>

                <figure
                  data-slot="pitch-gate"
                  data-alt="Gate B delivery yard checking PO-4422 pallets"
                  className="bg-white border-[4px] border-black shadow-[6px_6px_0px_#000] overflow-hidden"
                >
                  <div className="aspect-[16/8] w-full overflow-hidden border-b-[3px] border-black">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/images/gate-receiving-daylight.jpg"
                      alt="Gate B receiving bay electrical conduit racks"
                      width={1200}
                      height={896}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <figcaption className="px-3.5 py-1.5 bf-mono text-[11px] font-bold uppercase tracking-[0.04em] bg-[#99E885]">
                    GATE B RECEIVING · PO-4422 SHORTAGE CAUGHT BEFORE TRUCK DEPARTURE
                  </figcaption>
                </figure>
              </div>
            </div>
          </div>
        );

      case 8:
      default:
        return (
          <div className="relative h-full w-full flex flex-col justify-center items-center px-6 py-8 sm:px-14 bg-black text-white">
            <div
              aria-hidden="true"
              className="hidden sm:block absolute top-10 right-14 w-16 h-16 bg-[#FE90E8]"
              style={{
                clipPath:
                  "polygon(50% 0%, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%)",
              }}
            />

            <div className="relative max-w-[900px] w-full bg-black border-[4px] border-white shadow-[12px_12px_0px_#F7CB46] p-7 sm:p-12 text-center space-y-6">
              <span className="inline-block bg-[#99E885] text-black border-[3px] border-white px-4 py-1.5 bf-mono text-xs font-bold uppercase tracking-[0.08em]">
                09 · BUILT FOR KAYA AMBER &amp; LIVE JOBSITES
              </span>

              <h2 className="bf-display text-3xl sm:text-5xl lg:text-[52px] font-black uppercase leading-[0.98] tracking-[-0.03em] text-white">
                Don&rsquo;t guess under the crane. Let SiteLens verify it for Amber.
              </h2>

              <p className="bf-mono text-sm sm:text-base text-[#FFDC8B] max-w-[58ch] mx-auto leading-relaxed">
                Run live checks in 3D &amp; 2D CAD, upload submittal PDFs and IFC4 BIM models, or
                onboard your own construction site in 15 seconds at $0.00 offline.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-left">
                {[
                  { k: "Accuracy", v: "0.0% false positives on unseen stress tests", c: "#C0F7FE" },
                  { k: "Field ROI", v: "Stops $50K+ crane rework & short BOLs", c: "#F7CB46" },
                  { k: "Privacy", v: "Blurs faces locally & scrubs PII to role IDs", c: "#FE90E8" },
                ].map((c) => (
                  <div
                    key={c.k}
                    className="border-[3px] border-white p-3.5 text-black space-y-1"
                    style={{ backgroundColor: c.c }}
                  >
                    <div className="bf-mono text-xs font-bold uppercase">{c.k}</div>
                    <div className="text-xs font-semibold leading-snug">{c.v}</div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <Link
                  href="/workbench"
                  className="inline-flex items-center gap-2 bg-[#F7CB46] text-black border-[3px] border-white shadow-[6px_6px_0px_#FFFFFF] px-6 py-3.5 font-bold text-sm uppercase tracking-wide hover:-translate-x-0.5 hover:-translate-y-0.5 transition-transform"
                >
                  Open Live Workbench
                  <ArrowUpRight className="w-4 h-4" strokeWidth={2.5} aria-hidden="true" />
                </Link>
                <Link
                  href="/docs"
                  className="inline-flex items-center gap-2 bg-white text-black border-[3px] border-white shadow-[6px_6px_0px_#FE90E8] px-5 py-3.5 font-bold text-sm uppercase tracking-wide hover:-translate-x-0.5 hover:-translate-y-0.5 transition-transform"
                >
                  Docs &amp; 7 MCP Tools
                </Link>
              </div>
            </div>
          </div>
        );
    }
  };

  if (exportPdfMode) {
    return (
      <div className="bf-root bg-white text-black">
        <style>{`
          .bf-root { font-family: var(--font-inter-deck), 'Inter', sans-serif; }
          .bf-display { font-family: var(--font-inter-deck), 'Inter', sans-serif; }
          .bf-mono { font-family: var(--font-space-deck), 'Space Grotesk', monospace; }
          .bf-dot-grid {
            background-image: radial-gradient(circle, rgba(0, 0, 0, 0.35) 1.2px, transparent 1.2px);
            background-size: 24px 24px;
          }
          .bf-stripe-block {
            background: repeating-linear-gradient(45deg, #000, #000 4px, #99E885 4px, #99E885 12px);
            border: 3px solid #000;
          }
          @page { size: 1440px 810px; margin: 0; }
          @media print { html, body { margin: 0; padding: 0; } }
        `}</style>
        {Array.from({ length: SLIDES }, (_, i) => (
          <section
            key={i}
            aria-label={`Export slide ${i + 1} of ${SLIDES}`}
            className="relative w-[1440px] h-[810px] overflow-hidden"
            style={{
              backgroundColor: SLIDE_GROUNDS[i],
              pageBreakAfter: i < SLIDES - 1 ? "always" : "auto",
              breakAfter: i < SLIDES - 1 ? "page" : "auto",
            }}
          >
            {renderSlideBody(i)}
            <div className="absolute bottom-5 left-6 border-[3px] border-black bg-white text-black px-4 py-1.5 bf-mono text-xs font-bold uppercase tracking-[0.1em] shadow-[4px_4px_0px_#000]">
              0{i + 1} / 0{SLIDES}
            </div>
          </section>
        ))}
      </div>
    );
  }

  return (
    <div className="bf-root min-h-screen flex flex-col bg-[#F5F2EB] text-black">
      <style>{`
        .bf-root { font-family: var(--font-inter-deck), 'Inter', sans-serif; }
        .bf-display { font-family: var(--font-inter-deck), 'Inter', sans-serif; }
        .bf-mono { font-family: var(--font-space-deck), 'Space Grotesk', monospace; }
        .bf-dot-grid {
          background-image: radial-gradient(circle, rgba(0, 0, 0, 0.32) 1.2px, transparent 1.2px);
          background-size: 24px 24px;
        }
        .bf-stripe-block {
          background: repeating-linear-gradient(45deg, #000, #000 4px, #99E885 4px, #99E885 12px);
          border: 3px solid #000;
        }
        @media print {
          .bf-no-print { display: none !important; }
        }
      `}</style>

      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[var(--z-toast)] bg-black text-white px-4 py-2 text-xs font-bold"
      >
        Skip to main content
      </a>

      <div className="bf-no-print">
        <NavBar activePath="/pitch" items={NAV_ITEMS} />
      </div>

      <main
        id="main-content"
        className="flex-1 flex flex-col justify-between p-4 sm:p-6 lg:p-8 bg-[#F5F2EB]"
      >
        <div className="max-w-[1260px] w-full mx-auto flex-1 flex flex-col justify-between gap-5">
          <div className="sr-only" aria-live="polite">
            Slide {slide + 1} of {SLIDES}
          </div>

          <div className="bf-no-print flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2 bg-white border-[3px] border-black shadow-[4px_4px_0px_#000] px-4 py-1.5 bf-mono text-xs font-bold uppercase tracking-[0.1em]">
              <span>Slide {slide + 1} / {SLIDES}</span>
              <span className="text-black/40">·</span>
              <span>SITELENS PITCH DECK</span>
            </div>

            <a
              href="/sitelens-pitch-deck.pdf"
              download="SiteLens-Pitch-Deck.pdf"
              className="inline-flex items-center gap-2 bg-[#F7CB46] text-black border-[3px] border-black shadow-[4px_4px_0px_#000] px-4 py-1.5 bf-mono text-xs font-bold uppercase tracking-[0.06em] hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[6px_6px_0px_#000] transition-all"
            >
              <Download className="w-3.5 h-3.5" strokeWidth={2.5} aria-hidden="true" />
              <span>Download PDF</span>
            </a>
          </div>

          {/* Framed 16:9 Stage Canvas — ONLY this box changes background per slide */}
          <div
            key={slide}
            role="region"
            aria-roledescription="slide"
            aria-label={`Pitch slide ${slide + 1} of ${SLIDES}`}
            className="flex-1 min-h-[560px] border-[4px] border-black shadow-[8px_8px_0px_#000] overflow-hidden flex flex-col justify-center"
            style={{ backgroundColor: SLIDE_GROUNDS[slide] }}
          >
            {renderSlideBody(slide)}
          </div>

          <nav
            aria-label="Slide controls"
            className="bf-no-print flex flex-wrap items-center justify-between gap-4 pt-1"
          >
            <button
              type="button"
              disabled={slide === 0}
              onClick={() => go(slide - 1)}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 bg-white text-black border-[3px] border-black shadow-[4px_4px_0px_#000] text-sm font-bold uppercase tracking-wide hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[6px_6px_0px_#000] disabled:opacity-45 transition-all"
            >
              <ArrowLeft className="w-4 h-4" strokeWidth={2.5} aria-hidden="true" />
              Back
            </button>

            <ol className="flex flex-wrap items-center gap-1.5" aria-label="Slides">
              {Array.from({ length: SLIDES }, (_, n) => {
                const active = n === slide;
                return (
                  <li key={n}>
                    <button
                      type="button"
                      aria-label={`Slide ${n + 1}`}
                      aria-current={active ? "step" : undefined}
                      onClick={() => go(n)}
                      className={`min-w-[32px] min-h-[32px] px-2 border-[3px] border-black bf-mono text-xs font-bold transition-all ${
                        active
                          ? "bg-[#F7CB46] text-black shadow-[4px_4px_0px_#000] -translate-y-0.5"
                          : "bg-white text-black hover:bg-[#C0F7FE]"
                      }`}
                    >
                      {n + 1}
                    </button>
                  </li>
                );
              })}
            </ol>

            <button
              type="button"
              disabled={slide === SLIDES - 1}
              onClick={() => go(slide + 1)}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 bg-[#F7CB46] text-black border-[3px] border-black shadow-[4px_4px_0px_#000] text-sm font-bold uppercase tracking-wide hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[6px_6px_0px_#000] disabled:opacity-45 transition-all"
            >
              Continue
              <ArrowRight className="w-4 h-4" strokeWidth={2.5} aria-hidden="true" />
            </button>
          </nav>
        </div>
      </main>
    </div>
  );
}
