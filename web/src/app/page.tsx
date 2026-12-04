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
