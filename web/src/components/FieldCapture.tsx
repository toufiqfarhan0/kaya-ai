"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  Camera,
  FileAudio,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Mic,
  MicOff,
  Upload,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { API_BASE, fetchSampleFixtureFile } from "@/lib/api";

export type ActiveTab = "equipment" | "delivery" | "sitewalk" | "warehouse";

const EMPTY_TAGS: string[] = [];

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_AUDIO_BYTES = 25 * 1024 * 1024;

const DEFAULT_HORIZON_WALK_TEXT =
  "Level 2 HVAC ductwork on ACT-204 will slip 4 days waiting on HGR-L2-SET. Schneider panel on Level 2 is missing its neutral lug kit.";

const SITEWALK_QUICK_NOTES: Array<{ id: string; label: string; text: string }> = [
  {
    id: "delay-panel",
    label: "4-day hanger delay + Panel 2A/2B question",
    text: "Level 2 HVAC ductwork on ACT-204 will slip 4 days waiting on HGR-L2-SET.\nSchneider panel on Level 2 is missing its neutral lug kit.",
  },
  {
    id: "l3-early",
    label: "Level 3 chillers ready early",
    text: "Level 3 plant room ACT-301 for CH-3A is ready 2 days early for rigging.",
  },
  {
    id: "privacy-test",
    label: "Privacy test note",
    text: "John Miller (555-234-8910, john@vendor.com) confirmed ACT-401 CH-4B check is clear 1 day ahead of schedule.",
  },
];

const HORIZON_LOCATE_LABELS: Record<string, string> = {
  "CH-4B": "CH-4B (Chiller)",
  "SWB-M1": "SWB-M1 (Switchboard)",
  "LUG-KIT-400A": "LUG-KIT-400A (Lug Kits)",
  "GEN-01": "GEN-01 (Generator)",
  "YARD-PAD-01": "YARD-PAD-01 (Yard Zone)",
};

const DEFAULT_LOCATE_CHIPS: Array<{ query: string; label: string }> = [
  { query: "CH-4B", label: "CH-4B (Chiller)" },
  { query: "SWB-M1", label: "SWB-M1 (Switchboard)" },
  { query: "LUG-KIT-400A", label: "LUG-KIT-400A (Lug Kits)" },
  { query: "GEN-01", label: "GEN-01 (Generator)" },
  { query: "YARD-PAD-01", label: "YARD-PAD-01 (Yard Zone)" },
];

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

interface FilePreviewState {
  name: string;
  sizeKb: number;
  url: string | null;
  kind: "equipment" | "delivery" | "audio";
}

interface ZoneOptionItem {
  zone_id: string;
  name?: string;
  level?: string;
}

interface ScheduleOptionItem {
  activity_id: string;
  title?: string;
  zone_id?: string;
}

interface Props {
  activeProjectId: string;
  activeTab: ActiveTab;
  activeScenarioId: string | null;
  hasResult?: boolean;
  actionFailed?: boolean;
  suggestedTags?: string[];
  zoneOptions?: string[];
  zoneItems?: ZoneOptionItem[];
  scheduleItems?: ScheduleOptionItem[];
  poOptions?: string[];
  onTabChange: (tab: ActiveTab) => void;
  busy: boolean;
  onRunDemo?: (scenarioId: string) => void;
  onUploadEquipment: (file: File, zoneHint: string) => void;
  onUploadSlip: (file: File, poHint: string) => void;
  onUploadAudio: (file: File) => void;
  onSubmitTranscript: (text: string) => void;
  onLocateMaterial: (query: string) => void;
}

function ReticleCorners({ active }: { active: boolean }) {
  const tone = active
    ? "border-sl-brand"
    : "border-sl-brand/45 group-hover:border-sl-brand";
  return (
    <>
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute top-2 left-2 w-2.5 h-2.5 border-t-2 border-l-2 transition-colors duration-150 ${tone}`}
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute top-2 right-2 w-2.5 h-2.5 border-t-2 border-r-2 transition-colors duration-150 ${tone}`}
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute bottom-2 left-2 w-2.5 h-2.5 border-b-2 border-l-2 transition-colors duration-150 ${tone}`}
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute bottom-2 right-2 w-2.5 h-2.5 border-b-2 border-r-2 transition-colors duration-150 ${tone}`}
      />
    </>
  );
}

export function FieldCapture({
  activeProjectId,
  activeTab,
  activeScenarioId,
  hasResult = false,
  actionFailed = false,
  suggestedTags = EMPTY_TAGS,
  zoneOptions = EMPTY_TAGS,
  zoneItems,
  scheduleItems,
  poOptions = EMPTY_TAGS,
  onTabChange,
  busy,
  onRunDemo,
  onUploadEquipment,
  onUploadSlip,
  onUploadAudio,
  onSubmitTranscript,
  onLocateMaterial,
}: Props) {
  const [zoneHint, setZoneHint] = useState("");
  const [poHint, setPoHint] = useState("");
  const [walkText, setWalkText] = useState(DEFAULT_HORIZON_WALK_TEXT);
  const [materialQuery, setMaterialQuery] = useState("SWB-M1");
  const [preview, setPreview] = useState<FilePreviewState | null>(null);
  const [draggingOver, setDraggingOver] = useState<string | null>(null);
  const [sampleLoading, setSampleLoading] = useState(false);
  const [sampleErr, setSampleErr] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);

  const baseId = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const lastInitializedProjectRef = useRef<string>("PROJ-HORIZON-DC1");
  const activeProjectIdRef = useRef<string>(activeProjectId);
  const activeTabRef = useRef<ActiveTab>(activeTab);
  const autoSeededCustomRef = useRef<boolean>(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  activeProjectIdRef.current = activeProjectId;
  activeTabRef.current = activeTab;
  const shouldReduceMotion = useReducedMotion();

  useEffect(() => {
    return () => {
      if (preview?.url) {
        URL.revokeObjectURL(preview.url);
      }
    };
  }, [preview]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, []);

  // Clear file preview and speech recording on project switch or benchmark preset switch
  useEffect(() => {
    setPreview(null);
    setSampleErr(null);
    setVoiceNotice(null);
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore
      }
      setListening(false);
    }
  }, [activeProjectId]);

  useEffect(() => {
    if (activeScenarioId) {
      setPreview(null);
      setSampleErr(null);
    }
  }, [activeScenarioId]);

  // Sync default Locate query and walkText ONLY on actual project switch
  useEffect(() => {
    if (lastInitializedProjectRef.current !== activeProjectId) {
      lastInitializedProjectRef.current = activeProjectId;
      autoSeededCustomRef.current = false;
      setZoneHint("");
      setPoHint("");
      if (activeProjectId === "PROJ-HORIZON-DC1") {
        setMaterialQuery("SWB-M1");
        setWalkText(DEFAULT_HORIZON_WALK_TEXT);
      } else {
        setWalkText("");
        if (suggestedTags.length > 0) {
          autoSeededCustomRef.current = true;
          setMaterialQuery(suggestedTags[0] ?? "");
        } else {
          setMaterialQuery("");
        }
      }
    } else if (
      activeProjectId !== "PROJ-HORIZON-DC1" &&
      !autoSeededCustomRef.current &&
      suggestedTags.length > 0
    ) {
      autoSeededCustomRef.current = true;
      setMaterialQuery((prev) => prev || suggestedTags[0] || "");
    }
  }, [activeProjectId, suggestedTags]);

  function handleSelectFile(file: File, kind: "equipment" | "delivery" | "audio") {
    setSampleErr(null);
    const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
    const objectUrl =
      kind !== "audio" && !isPdf && typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
        ? URL.createObjectURL(file)
        : null;
    setPreview({
      name: file.name,
      sizeKb: Math.max(1, Math.round(file.size / 1024)),
      url: objectUrl,
      kind,
    });
  }

  function validateAndSubmitFile(file: File, kind: "equipment" | "delivery" | "audio") {
    if (isDisabled) return;
    if (kind === "audio") {
      if (!file.type.startsWith("audio/") && !/\.(wav|mp3|m4a)$/i.test(file.name)) {
        setSampleErr("Select a valid WAV, MP3, or M4A audio recording.");
        return;
      }
      if (file.size > MAX_AUDIO_BYTES) {
        setSampleErr("Audio recording exceeds 25 MB limit.");
        return;
      }
      handleSelectFile(file, "audio");
      onUploadAudio(file);
      return;
    }

    const isPdf = kind === "delivery" && (file.type === "application/pdf" || /\.pdf$/i.test(file.name));
    const isImage = file.type.startsWith("image/") || /\.(png|jpe?g|webp)$/i.test(file.name);
    if (!isImage && !isPdf) {
      setSampleErr(
        kind === "equipment"
          ? "Select a valid PNG or JPEG equipment photo."
          : "Select a valid PNG, JPEG, or PDF packing slip."
      );
      return;
    }
    const maxBytes = isPdf ? MAX_AUDIO_BYTES : MAX_IMAGE_BYTES;
    if (file.size > maxBytes) {
      setSampleErr(isPdf ? "PDF packing slip exceeds 25 MB limit." : "Image exceeds 10 MB limit.");
      return;
    }
    handleSelectFile(file, kind);
    if (kind === "equipment") {
      onUploadEquipment(file, zoneHint);
    } else {
      onUploadSlip(file, poHint);
    }
  }

  async function runFixtureUpload(filename: string, kind: "equipment" | "delivery" | "audio") {
    const projectAtClick = activeProjectId;
    const tabAtClick = activeTab;
    setSampleLoading(true);
    setSampleErr(null);
    try {
      const mime = kind === "audio" ? "audio/wav" : "image/png";
      const file = await fetchSampleFixtureFile(filename, mime);
      if (projectAtClick !== activeProjectIdRef.current || tabAtClick !== activeTabRef.current) {
        return;
      }
      handleSelectFile(file, kind);
      if (kind === "equipment") onUploadEquipment(file, zoneHint);
      else if (kind === "delivery") onUploadSlip(file, poHint);
      else onUploadAudio(file);
    } catch (err) {
      setSampleErr(err instanceof Error ? err.message : "Could not load sample fixture.");
    } finally {
      setSampleLoading(false);
    }
  }

  function handleVoiceToggle() {
    setVoiceNotice(null);
    if (listening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore
      }
      setListening(false);
      return;
    }

    if (typeof window === "undefined") return;
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const RecognitionCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!RecognitionCtor) {
      setVoiceNotice(
        "Voice dictation is unavailable in this browser — type or paste your memo below, or upload a .wav file."
      );
      return;
    }

    try {
      const recognition = new RecognitionCtor();
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.lang = "en-US";
      recognition.onresult = (event) => {
        const parts: string[] = [];
        for (let i = 0; i < event.results.length; i += 1) {
          const item = event.results[i];
          if (item && item[0]?.transcript) {
            parts.push(item[0].transcript.trim());
          }
        }
        const spoken = parts.filter(Boolean).join(" ").trim();
        if (spoken) {
          setWalkText((prev) => (prev.trim() ? `${prev.trim()}\n${spoken}` : spoken));
        }
      };
      recognition.onerror = () => {
        setListening(false);
        setVoiceNotice("Could not capture microphone audio — type your memo below or upload a .wav file.");
      };
      recognition.onend = () => {
        setListening(false);
      };
      recognitionRef.current = recognition;
      setListening(true);
      recognition.start();
    } catch {
      setListening(false);
      setVoiceNotice(
        "Voice dictation is unavailable in this browser — type or paste your memo below, or upload a .wav file."
      );
    }
  }

  const tabs: { id: ActiveTab; label: string }[] = [
    { id: "equipment", label: "Equipment" },
    { id: "delivery", label: "Gate slip" },
    { id: "sitewalk", label: "Site walk" },
    { id: "warehouse", label: "Locate" },
  ];

  function handleTabSelect(nextTab: ActiveTab) {
    setSampleErr(null);
    setVoiceNotice(null);
    onTabChange(nextTab);
  }

  function handleTabKeyDown(e: React.KeyboardEvent, idx: number) {
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % tabs.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = tabs.length - 1;
    if (nextIdx !== null) {
      e.preventDefault();
      const targetTab = tabs[nextIdx];
      if (targetTab) {
        handleTabSelect(targetTab.id);
        tabRefs.current[nextIdx]?.focus();
      }
    }
  }

  const isDisabled = busy || sampleLoading;

  const visiblePreview =
    preview &&
    ((activeTab === "equipment" && preview.kind === "equipment") ||
      (activeTab === "delivery" && preview.kind === "delivery") ||
      (activeTab === "sitewalk" && preview.kind === "audio"))
      ? preview
      : null;

  const isHorizon = activeProjectId === "PROJ-HORIZON-DC1";

  const locateChips: Array<{ query: string; label: string }> = isHorizon
    ? DEFAULT_LOCATE_CHIPS
    : suggestedTags.slice(0, 5).map((tag) => ({
        query: tag,
        label: HORIZON_LOCATE_LABELS[tag] ?? tag,
      }));

  const dynamicZonePlaceholder = isHorizon
    ? "Room 302 or L4-PENTHOUSE-N…"
    : zoneOptions[0]
      ? `e.g. ${zoneOptions[0]}…`
      : "Enter room or zone ID…";

  const dynamicPoPlaceholder = isHorizon
    ? "PO-4422…"
    : poOptions[0]
      ? `e.g. ${poOptions[0]}…`
      : "Enter PO number…";

  const dynamicWalkPlaceholder = isHorizon
    ? "Describe delays, missing parts, or ready zones (e.g., ACT-204 or CH-4B)…"
    : `Describe delays, readiness, or status (${[scheduleItems?.[0]?.activity_id, suggestedTags[0]].filter(Boolean).join(" or ") || "tag/activity"})…`;

  const dynamicLocatePlaceholder = isHorizon
    ? "SWB-M1, CH-4B, LUG-KIT-400A…"
    : suggestedTags.slice(0, 3).join(", ") || "Enter tag, PO, or serial…";

  const activeQuickNotes: Array<{ id: string; label: string; text: string }> = isHorizon
    ? SITEWALK_QUICK_NOTES
    : [
        ...(scheduleItems?.[0]
          ? [
              {
                id: "site-delay",
                label: `${scheduleItems[0].activity_id} delayed 2 days`,
                text: `${scheduleItems[0].activity_id}${suggestedTags[0] ? ` for ${suggestedTags[0]}` : ""} will slip 2 days pending site check.`,
              },
            ]
          : suggestedTags[0]
            ? [
                {
                  id: "site-tag",
                  label: `${suggestedTags[0]} ready early`,
                  text: `${suggestedTags[0]} installation area is ready 1 day ahead of schedule.`,
                },
              ]
            : []),
        {
          id: "site-privacy",
          label: "Privacy test note",
          text: `John Miller (555-234-8910) confirmed ${suggestedTags[0] ?? scheduleItems?.[0]?.activity_id ?? "panel check"} is ready 1 day ahead of schedule.`,
        },
      ];

  const zoneChipList = (zoneItems && zoneItems.length > 0
    ? zoneItems.slice(0, 4).map((z) => ({
        id: z.zone_id,
        label: z.name ? `${z.zone_id} (${z.name.split(" ").slice(0, 2).join(" ")})` : z.zone_id,
      }))
    : zoneOptions.slice(0, 4).map((z) => ({ id: z, label: z })));

  return (
    <div className="min-w-0 w-full divide-y divide-sl-hairline">
      {/* Real Field Capture Inputs First */}
      <section aria-label="Live field capture" className="p-4 space-y-4 min-w-0">
        <div
          role="tablist"
          aria-label="Verification workflow"
          className="grid grid-cols-2 sm:grid-cols-4 gap-1 co-groove p-1 min-w-0"
        >
          {tabs.map((t, idx) => {
            const selected = activeTab === t.id;
            return (
              <button
                key={t.id}
                ref={(el) => {
                  tabRefs.current[idx] = el;
                }}
                id={`${baseId}-tab-${t.id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={`${baseId}-panel-${t.id}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => handleTabSelect(t.id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={`relative z-10 min-h-[44px] px-2.5 py-1.5 rounded-stock text-xs font-medium whitespace-nowrap transition-colors duration-150 ${
                  selected ? "text-sl-ink" : "text-sl-mute hover:text-sl-ink"
                }`}
              >
                {selected && (
                  <motion.span
                    layoutId={`sl-tab-pill-${baseId}`}
                    transition={
                      shouldReduceMotion
                        ? { duration: 0 }
                        : { type: "spring", stiffness: 520, damping: 38 }
                    }
                    aria-hidden="true"
                    className="absolute inset-0 -z-10 rounded-stock bg-sl-surface shadow-[var(--edge-stock),var(--cast-stock)]"
                  />
                )}
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <div
          role="tabpanel"
          id={`${baseId}-panel-${activeTab}`}
          aria-labelledby={`${baseId}-tab-${activeTab}`}
        >
          {activeTab === "equipment" && (
            <div className="space-y-3 min-w-0">
              <div className="space-y-1.5">
                <label htmlFor="zone-hint-input" className="block text-xs font-medium text-sl-secondary">
                  Room or zone hint (optional)
                </label>
                <Input
                  id="zone-hint-input"
                  name="zone_hint"
                  list={`${baseId}-zone-list`}
                  autoComplete="off"
                  spellCheck={false}
                  value={zoneHint}
                  onChange={(e) => setZoneHint(e.target.value)}
                  placeholder={dynamicZonePlaceholder}
                />
                {zoneChipList.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {zoneChipList.map((zc) => (
                      <button
                        key={zc.id}
                        type="button"
                        disabled={isDisabled}
                        onClick={() => setZoneHint(zc.id)}
                        className="min-h-[36px] px-2.5 py-1 co-btn-card text-xs text-sl-secondary hover:text-sl-ink tabular-figures"
                      >
                        {zc.label}
                      </button>
                    ))}
                  </div>
                )}
                {zoneOptions.length > 0 && (
                  <datalist id={`${baseId}-zone-list`}>
                    {zoneOptions.map((z) => (
                      <option key={z} value={z} />
                    ))}
                  </datalist>
                )}
              </div>

              <label
                onDragOver={(e) => {
                  e.preventDefault();
                  setDraggingOver("equipment");
                }}
                onDragLeave={() => setDraggingOver(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDraggingOver(null);
                  const f = e.dataTransfer.files?.[0];
                  if (f) validateAndSubmitFile(f, "equipment");
                }}
                className={`group relative flex items-center justify-between gap-3 min-h-[72px] rounded-inner border border-dashed px-4 py-3 transition-colors duration-150 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--color-focus)] ${
                  isDisabled ? "cursor-not-allowed opacity-55" : "cursor-pointer"
                } ${
                  draggingOver === "equipment"
                    ? "border-sl-brand bg-sl-brand-tint"
                    : "border-sl-hairline-strong bg-sl-recessed hover:border-sl-brand"
                }`}
              >
                <ReticleCorners active={draggingOver === "equipment"} />
                <div className="flex items-center gap-2.5 min-w-0">
                  <Camera className="w-4 h-4 text-sl-brand shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-sl-ink">Drop or select nameplate photo</div>
                    <div className="text-xs text-sl-mute">Worker faces hidden locally, 10 MB max</div>
                  </div>
                </div>
                <Upload className="w-4 h-4 text-sl-mute group-hover:text-sl-brand shrink-0 transition-colors" strokeWidth={1.6} aria-hidden="true" />
                <input
                  type="file"
                  accept="image/*"
                  disabled={isDisabled}
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.currentTarget.value = "";
                    if (f) validateAndSubmitFile(f, "equipment");
                  }}
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label
                  className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2 co-btn-card text-xs font-medium text-sl-ink focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--color-focus)] ${
                    isDisabled ? "opacity-55 cursor-not-allowed" : "cursor-pointer"
                  }`}
                >
                  <Camera className="w-3.5 h-3.5 text-sl-brand shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span>Take camera photo (phone)</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    disabled={isDisabled}
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.currentTarget.value = "";
                      if (f) validateAndSubmitFile(f, "equipment");
                    }}
                  />
                </label>

                <label
                  className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2 co-btn-card text-xs font-medium text-sl-ink focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--color-focus)] ${
                    isDisabled ? "opacity-55 cursor-not-allowed" : "cursor-pointer"
                  }`}
                >
                  <ImageIcon className="w-3.5 h-3.5 text-sl-secondary shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span>Choose photo from device</span>
                  <input
                    type="file"
                    accept="image/*,application/pdf,.pdf"
                    disabled={isDisabled}
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.currentTarget.value = "";
                      if (f) validateAndSubmitFile(f, "equipment");
                    }}
                  />
                </label>
              </div>

              {isHorizon ? (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    disabled={isDisabled}
                    onClick={() => void runFixtureUpload("ch4b_room302.png", "equipment")}
                    className="min-h-[44px] inline-flex items-center py-1 underline underline-offset-2 text-sl-secondary hover:text-sl-brand disabled:opacity-50 transition-colors"
                  >
                    {sampleLoading ? "Uploading sample…" : "Try wrong-floor chiller sample"}
                  </button>
                  <a
                    href={`${API_BASE}/api/v1/fixtures/ch4b_room302.png`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] inline-flex items-center py-1 text-xs text-sl-mute hover:text-sl-ink transition-colors whitespace-nowrap"
                  >
                    Inspect sample image
                  </a>
                </div>
              ) : (
                suggestedTags.length > 0 && (
                  <p className="text-xs text-sl-mute leading-relaxed">
                    Upload a nameplate photo matching this site&rsquo;s tags:{" "}
                    <span className="font-medium text-sl-secondary">{suggestedTags.slice(0, 4).join(", ")}</span>
                  </p>
                )
              )}
            </div>
          )}

          {activeTab === "delivery" && (
            <div className="space-y-3 min-w-0">
              <div className="space-y-1.5">
                <label htmlFor="po-hint-input" className="block text-xs font-medium text-sl-secondary">
                  Purchase order hint (optional)
                </label>
                <Input
                  id="po-hint-input"
                  name="po_hint"
                  list={`${baseId}-po-list`}
                  autoComplete="off"
                  spellCheck={false}
                  value={poHint}
                  onChange={(e) => setPoHint(e.target.value)}
                  placeholder={dynamicPoPlaceholder}
                />
                {poOptions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {poOptions.slice(0, 4).map((po) => (
                      <button
                        key={po}
                        type="button"
                        disabled={isDisabled}
                        onClick={() => setPoHint(po)}
                        className="min-h-[36px] px-2.5 py-1 co-btn-card text-xs text-sl-secondary hover:text-sl-ink tabular-figures"
                      >
                        {po}
                      </button>
                    ))}
                  </div>
                )}
                {poOptions.length > 0 && (
                  <datalist id={`${baseId}-po-list`}>
                    {poOptions.map((po) => (
                      <option key={po} value={po} />
                    ))}
                  </datalist>
                )}
              </div>

              <label
                onDragOver={(e) => {
                  e.preventDefault();
                  setDraggingOver("delivery");
                }}
                onDragLeave={() => setDraggingOver(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDraggingOver(null);
                  const f = e.dataTransfer.files?.[0];
                  if (f) validateAndSubmitFile(f, "delivery");
                }}
                className={`group relative flex items-center justify-between gap-3 min-h-[72px] rounded-inner border border-dashed px-4 py-3 transition-colors duration-150 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--color-focus)] ${
                  isDisabled ? "cursor-not-allowed opacity-55" : "cursor-pointer"
                } ${
                  draggingOver === "delivery"
                    ? "border-sl-brand bg-sl-brand-tint"
                    : "border-sl-hairline-strong bg-sl-recessed hover:border-sl-brand"
                }`}
              >
                <ReticleCorners active={draggingOver === "delivery"} />
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileSpreadsheet className="w-4 h-4 text-sl-brand shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-sl-ink">Drop or select packing slip</div>
                    <div className="text-xs text-sl-mute">Photo or PDF packing slip, 25 MB max</div>
                  </div>
                </div>
                <Upload className="w-4 h-4 text-sl-mute group-hover:text-sl-brand shrink-0 transition-colors" strokeWidth={1.6} aria-hidden="true" />
                <input
                  type="file"
                  accept="image/*,application/pdf,.pdf"
                  disabled={isDisabled}
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.currentTarget.value = "";
                    if (f) validateAndSubmitFile(f, "delivery");
                  }}
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label
                  className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2 co-btn-card text-xs font-medium text-sl-ink focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--color-focus)] ${
                    isDisabled ? "opacity-55 cursor-not-allowed" : "cursor-pointer"
                  }`}
                >
                  <Camera className="w-3.5 h-3.5 text-sl-brand shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span>Take camera photo (phone)</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    disabled={isDisabled}
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.currentTarget.value = "";
                      if (f) validateAndSubmitFile(f, "delivery");
                    }}
                  />
                </label>

                <label
                  className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2 co-btn-card text-xs font-medium text-sl-ink focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--color-focus)] ${
                    isDisabled ? "opacity-55 cursor-not-allowed" : "cursor-pointer"
                  }`}
                >
                  <ImageIcon className="w-3.5 h-3.5 text-sl-secondary shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span>Choose photo from device</span>
                  <input
                    type="file"
                    accept="image/*,application/pdf,.pdf"
                    disabled={isDisabled}
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.currentTarget.value = "";
                      if (f) validateAndSubmitFile(f, "delivery");
                    }}
                  />
                </label>
              </div>

              {isHorizon ? (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    disabled={isDisabled}
                    onClick={() => void runFixtureUpload("po4422_slip_short.png", "delivery")}
                    className="min-h-[44px] inline-flex items-center py-1 underline underline-offset-2 text-sl-secondary hover:text-sl-brand disabled:opacity-50 transition-colors"
                  >
                    {sampleLoading ? "Uploading sample…" : "Try short-delivery slip sample"}
                  </button>
                  <a
                    href={`${API_BASE}/api/v1/fixtures/po4422_slip_short.png`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] inline-flex items-center py-1 text-xs text-sl-mute hover:text-sl-ink transition-colors whitespace-nowrap"
                  >
                    Inspect sample slip
                  </a>
                </div>
              ) : (
                poOptions.length > 0 && (
                  <p className="text-xs text-sl-mute leading-relaxed">
                    Upload any packing slip photo referencing{" "}
                    <span className="font-medium text-sl-secondary">{poOptions.slice(0, 3).join(", ")}</span>
                  </p>
                )
              )}
            </div>
          )}

          {activeTab === "sitewalk" && (
            <div className="space-y-3 min-w-0">
              <label
                onDragOver={(e) => {
                  e.preventDefault();
                  setDraggingOver("sitewalk");
                }}
                onDragLeave={() => setDraggingOver(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDraggingOver(null);
                  const f = e.dataTransfer.files?.[0];
                  if (f) validateAndSubmitFile(f, "audio");
                }}
                className={`group relative flex items-center justify-between gap-3 min-h-[68px] rounded-inner border border-dashed px-4 py-3 transition-colors duration-150 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--color-focus)] ${
                  isDisabled ? "cursor-not-allowed opacity-55" : "cursor-pointer"
                } ${
                  draggingOver === "sitewalk"
                    ? "border-sl-brand bg-sl-brand-tint"
                    : "border-sl-hairline-strong bg-sl-recessed hover:border-sl-brand"
                }`}
              >
                <ReticleCorners active={draggingOver === "sitewalk"} />
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileAudio className="w-4 h-4 text-sl-brand shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-sl-ink">Drop or select site-walk audio (.wav / .mp3 / .m4a)</div>
                    <div className="text-xs text-sl-mute">Personal names hidden automatically, 25 MB max</div>
                  </div>
                </div>
                <Upload className="w-4 h-4 text-sl-mute group-hover:text-sl-brand shrink-0 transition-colors" strokeWidth={1.6} aria-hidden="true" />
                <input
                  type="file"
                  accept="audio/wav,audio/mpeg,audio/mp4,.wav,.mp3,.m4a,audio/*"
                  disabled={isDisabled}
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.currentTarget.value = "";
                    if (f) validateAndSubmitFile(f, "audio");
                  }}
                />
              </label>

              <div className="space-y-1.5">
                <div className="text-xs font-medium text-sl-secondary">Quick-note presets</div>
                <div className="flex flex-wrap gap-1.5">
                  {activeQuickNotes.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={isDisabled}
                      onClick={() => {
                        setWalkText(preset.text);
                        setVoiceNotice(null);
                      }}
                      className="min-h-[44px] px-3 py-1.5 co-btn-card text-xs font-medium text-sl-ink text-left"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="walk-transcript-input" className="block text-xs font-medium text-sl-secondary">
                    Or type / dictate walkdown note
                  </label>
                  <button
                    type="button"
                    aria-pressed={listening}
                    disabled={isDisabled}
                    onClick={handleVoiceToggle}
                    className={`inline-flex items-center gap-1.5 min-h-[44px] px-3 py-1.5 co-btn-card text-xs font-medium whitespace-nowrap ${
                      listening ? "border border-sl-brand text-sl-brand" : "text-sl-ink"
                    }`}
                  >
                    {listening ? (
                      <>
                        <MicOff className="w-3.5 h-3.5 text-sl-hold" strokeWidth={1.75} aria-hidden="true" />
                        <span>Stop dictation</span>
                      </>
                    ) : (
                      <>
                        <Mic className="w-3.5 h-3.5 text-sl-brand" strokeWidth={1.75} aria-hidden="true" />
                        <span>Voice note (Mic)</span>
                      </>
                    )}
                  </button>
                </div>
                <textarea
                  id="walk-transcript-input"
                  name="walk_transcript"
                  rows={3}
                  value={walkText}
                  onChange={(e) => setWalkText(e.target.value)}
                  placeholder={dynamicWalkPlaceholder}
                  className="w-full rounded-inner border border-sl-hairline-strong bg-sl-surface px-3.5 py-2.5 text-base sm:text-xs text-sl-ink leading-relaxed transition-[border-color] duration-150 focus-visible:outline-2 focus-visible:outline-[var(--color-focus)]"
                />
                {voiceNotice && (
                  <p role="status" aria-live="polite" className="text-xs text-sl-secondary leading-relaxed">
                    {voiceNotice}
                  </p>
                )}
              </div>

              <Button
                variant="brand"
                disabled={isDisabled || !walkText.trim()}
                onClick={() => {
                  setSampleErr(null);
                  onSubmitTranscript(walkText);
                }}
                className="w-full min-h-[44px]"
              >
                Extract cited actions
              </Button>

              {isHorizon && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    disabled={isDisabled}
                    onClick={() => {
                      setWalkText(DEFAULT_HORIZON_WALK_TEXT);
                      if (onRunDemo) onRunDemo("sitewalk_audio");
                      else onSubmitTranscript(DEFAULT_HORIZON_WALK_TEXT);
                    }}
                    className="min-h-[44px] inline-flex items-center py-1 underline underline-offset-2 text-sl-secondary hover:text-sl-brand disabled:opacity-50 transition-colors"
                  >
                    Try sample walkdown memo
                  </button>
                </div>
              )}
            </div>
          )}

          {activeTab === "warehouse" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setSampleErr(null);
                if (!isDisabled && materialQuery.trim()) {
                  onLocateMaterial(materialQuery);
                }
              }}
              className="space-y-3 min-w-0"
            >
              <div className="space-y-1.5">
                <label htmlFor="locate-query-input" className="block text-xs font-medium text-sl-secondary">
                  Asset tag, PO number, or serial
                </label>
                <Input
                  id="locate-query-input"
                  name="locate_query"
                  autoComplete="off"
                  spellCheck={false}
                  value={materialQuery}
                  onChange={(e) => setMaterialQuery(e.target.value)}
                  placeholder={dynamicLocatePlaceholder}
                />
              </div>
              {locateChips.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {locateChips.map((chip) => {
                    const tag = chip.query;
                    return (
                      <button
                        key={tag}
                        type="button"
                        disabled={isDisabled}
                        onClick={() => {
                          setMaterialQuery(tag);
                          onLocateMaterial(tag);
                        }}
                        className="min-h-[44px] px-3 py-1.5 co-btn-card font-medium text-xs text-sl-ink tabular-figures"
                      >
                        {chip.label}
                      </button>
                    );
                  })}
                </div>
              )}
              <Button
                type="submit"
                variant="brand"
                disabled={isDisabled || !materialQuery.trim()}
                className="w-full min-h-[44px]"
              >
                Find staging rack
              </Button>
            </form>
          )}
        </div>

        {sampleErr && (
          <p role="alert" className="text-xs text-sl-hold font-medium">
            {sampleErr}
          </p>
        )}

        {visiblePreview && (
          <div className="flex items-center justify-between gap-2.5 rounded-inner border border-sl-hairline-strong bg-sl-recessed p-2.5 text-xs">
            <div className="flex items-center gap-2.5 min-w-0">
              {visiblePreview.url ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={visiblePreview.url}
                    alt={`Preview of ${visiblePreview.name}`}
                    width={48}
                    height={48}
                    className="h-12 w-12 shrink-0 rounded-inner border border-sl-hairline-strong object-cover bg-sl-surface"
                  />
                </>
              ) : (
                <span className="h-12 w-12 shrink-0 rounded-inner border border-sl-hairline-strong bg-sl-surface flex items-center justify-center">
                  {visiblePreview.kind === "audio" ? (
                    <FileAudio className="w-5 h-5 text-sl-brand" strokeWidth={1.6} aria-hidden="true" />
                  ) : (
                    <FileText className="w-5 h-5 text-sl-brand" strokeWidth={1.6} aria-hidden="true" />
                  )}
                </span>
              )}
              <div className="min-w-0 space-y-1">
                <div className="text-xs font-medium text-sl-ink truncate">
                  {visiblePreview.name}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-sl-mute tabular-figures">
                  <span className="text-xs">{visiblePreview.sizeKb} KB</span>
                  <span
                    className={`inline-flex items-center rounded-stock px-2 py-0.5 text-xs font-medium ${
                      busy
                        ? "bg-sl-brand-tint text-sl-brand"
                        : actionFailed
                          ? "bg-sl-hold-tint text-sl-hold border border-sl-hold/30"
                          : hasResult
                            ? "bg-sl-surface text-sl-ink border border-sl-hairline-strong"
                            : "bg-sl-surface text-sl-mute"
                    }`}
                  >
                    {busy ? "checking…" : actionFailed ? "failed" : hasResult ? "faces hidden" : "selected"}
                  </span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPreview(null)}
              aria-label="Clear uploaded file preview"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-stock text-sl-mute hover:text-sl-ink hover:bg-sl-surface transition-colors"
            >
              <X className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
