"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Camera, FileSpreadsheet, FileAudio, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { API_BASE, fetchSampleFixtureFile } from "@/lib/api";

export type ActiveTab = "equipment" | "delivery" | "sitewalk" | "warehouse";

const EMPTY_TAGS: string[] = [];

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_AUDIO_BYTES = 25 * 1024 * 1024;

interface FilePreviewState {
  name: string;
  sizeKb: number;
  url: string | null;
  kind: "equipment" | "delivery" | "audio";
}

interface Props {
  activeProjectId: string;
  activeTab: ActiveTab;
  activeScenarioId: string | null;
  hasResult?: boolean;
  suggestedTags?: string[];
  zoneOptions?: string[];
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
    : "border-sl-brand/50 group-hover:border-sl-brand";
  return (
    <>
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute top-1.5 left-1.5 w-2.5 h-2.5 border-t-2 border-l-2 transition-colors duration-150 ${tone}`}
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute top-1.5 right-1.5 w-2.5 h-2.5 border-t-2 border-r-2 transition-colors duration-150 ${tone}`}
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute bottom-1.5 left-1.5 w-2.5 h-2.5 border-b-2 border-l-2 transition-colors duration-150 ${tone}`}
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute bottom-1.5 right-1.5 w-2.5 h-2.5 border-b-2 border-r-2 transition-colors duration-150 ${tone}`}
      />
    </>
  );
}

export function FieldCapture({
  activeProjectId,
  activeTab,
  activeScenarioId,
  hasResult = false,
  suggestedTags = EMPTY_TAGS,
  zoneOptions = EMPTY_TAGS,
  poOptions = EMPTY_TAGS,
  onTabChange,
  busy,
  onUploadEquipment,
  onUploadSlip,
  onUploadAudio,
  onSubmitTranscript,
  onLocateMaterial,
}: Props) {
  const [zoneHint, setZoneHint] = useState("");
  const [poHint, setPoHint] = useState("");
  const [walkText, setWalkText] = useState(
    "Level 2 HVAC ductwork on ACT-204 will slip 4 days waiting on HGR-L2-SET. Schneider panel on Level 2 is missing its neutral lug kit."
  );
  const [materialQuery, setMaterialQuery] = useState("SWB-M1");
  const [preview, setPreview] = useState<FilePreviewState | null>(null);
  const [draggingOver, setDraggingOver] = useState<string | null>(null);
  const [sampleLoading, setSampleLoading] = useState(false);
  const [sampleErr, setSampleErr] = useState<string | null>(null);

  const baseId = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const lastInitializedProjectRef = useRef<string>("PROJ-HORIZON-DC1");
  const activeProjectIdRef = useRef<string>(activeProjectId);
  const autoSeededCustomRef = useRef<boolean>(false);
  activeProjectIdRef.current = activeProjectId;
  const shouldReduceMotion = useReducedMotion();

  useEffect(() => {
    return () => {
      if (preview?.url) {
        URL.revokeObjectURL(preview.url);
      }
    };
  }, [preview]);

  // Clear file preview on project switch or when switching INTO a benchmark preset (never when starting a custom upload)
  useEffect(() => {
    setPreview(null);
    setSampleErr(null);
  }, [activeProjectId]);

  useEffect(() => {
    if (activeScenarioId) {
      setPreview(null);
      setSampleErr(null);
    }
  }, [activeScenarioId]);

  // Sync default Locate query ONLY on actual project switch (never overwrite user-cleared text)
  useEffect(() => {
    if (lastInitializedProjectRef.current !== activeProjectId) {
      lastInitializedProjectRef.current = activeProjectId;
      autoSeededCustomRef.current = false;
      setZoneHint("");
      setPoHint("");
      if (activeProjectId === "PROJ-HORIZON-DC1") {
        setMaterialQuery("SWB-M1");
      } else if (suggestedTags.length > 0) {
        autoSeededCustomRef.current = true;
        setMaterialQuery(suggestedTags[0] ?? "");
      } else {
        setMaterialQuery("");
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
    const objectUrl =
      kind !== "audio" && typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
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
      if (!file.type.startsWith("audio/") && !/\.wav$/i.test(file.name)) {
        setSampleErr("Select a valid WAV audio recording.");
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

    if (!file.type.startsWith("image/") && !/\.(png|jpe?g|webp)$/i.test(file.name)) {
      setSampleErr(
        kind === "equipment"
          ? "Select a valid PNG or JPEG equipment photo."
          : "Select a valid PNG or JPEG packing slip."
      );
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setSampleErr("Image exceeds 10 MB limit.");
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
    setSampleLoading(true);
    setSampleErr(null);
    try {
      const mime = kind === "audio" ? "audio/wav" : "image/png";
      const file = await fetchSampleFixtureFile(filename, mime);
      if (projectAtClick !== activeProjectIdRef.current) return;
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

  const tabs: { id: ActiveTab; label: string }[] = [
    { id: "equipment", label: "Equipment" },
    { id: "delivery", label: "Gate slip" },
    { id: "sitewalk", label: "Site walk" },
    { id: "warehouse", label: "Locate" },
  ];

  function handleTabSelect(nextTab: ActiveTab) {
    setSampleErr(null);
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

  return (
    <div className="min-w-0 w-full divide-y divide-sl-hairline">
      {/* Real Field Capture Inputs First */}
      <section aria-label="Live field capture" className="p-4 space-y-4 min-w-0">
        <div
          role="tablist"
          aria-label="Verification workflow"
          className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-sl-hairline-strong border border-sl-hairline-strong min-w-0"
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
                className={`relative z-10 min-h-[36px] px-2 py-1.5 rounded-none bg-sl-recessed text-xs font-medium whitespace-nowrap transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sl-brand ${
                  selected ? "text-sl-ink font-bold" : "text-sl-mute hover:text-sl-ink"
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
                    className="absolute inset-0 -z-10 rounded-none bg-sl-surface border-b-2 border-sl-brand"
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
                  placeholder="Room 302 or L4-PENTHOUSE-N…"
                />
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
                className={`group relative flex items-center justify-between gap-3 min-h-[68px] rounded-none border border-dashed px-4 py-3 transition-colors duration-150 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-sl-brand ${
                  isDisabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"
                } ${
                  draggingOver === "equipment"
                    ? "border-sl-brand bg-sl-brand-tint"
                    : "border-sl-hairline-strong bg-sl-recessed hover:border-sl-ink"
                }`}
              >
                <ReticleCorners active={draggingOver === "equipment"} />
                <div className="flex items-center gap-2.5 min-w-0">
                  <Camera className="w-4 h-4 text-sl-brand shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-sl-ink">Drop or select nameplate photo</div>
                    <div className="text-xs text-sl-mute">Faces blurred locally, 10 MB max</div>
                  </div>
                </div>
                <Upload className="w-4 h-4 text-sl-mute group-hover:text-sl-brand shrink-0 transition-colors" strokeWidth={1.6} aria-hidden="true" />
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

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  disabled={isDisabled}
                  onClick={() => void runFixtureUpload("ch4b_room302.png", "equipment")}
                  className="min-h-[36px] py-1 underline underline-offset-2 text-sl-secondary hover:text-sl-brand disabled:opacity-50 transition-colors"
                >
                  {sampleLoading ? "Uploading sample…" : "Test upload with ch4b_room302.png"}
                </button>
                <a
                  href={`${API_BASE}/api/v1/fixtures/ch4b_room302.png`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[36px] inline-flex items-center py-1 text-xs text-sl-mute hover:text-sl-ink transition-colors whitespace-nowrap"
                >
                  Inspect file
                </a>
              </div>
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
                  placeholder="PO-4422…"
                />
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
                className={`group relative flex items-center justify-between gap-3 min-h-[68px] rounded-none border border-dashed px-4 py-3 transition-colors duration-150 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-sl-brand ${
                  isDisabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"
                } ${
                  draggingOver === "delivery"
                    ? "border-sl-brand bg-sl-brand-tint"
                    : "border-sl-hairline-strong bg-sl-recessed hover:border-sl-ink"
                }`}
              >
                <ReticleCorners active={draggingOver === "delivery"} />
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileSpreadsheet className="w-4 h-4 text-sl-brand shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-sl-ink">Drop or select packing slip</div>
                    <div className="text-xs text-sl-mute">Reconciles open PO lines, 10 MB max</div>
                  </div>
                </div>
                <Upload className="w-4 h-4 text-sl-mute group-hover:text-sl-brand shrink-0 transition-colors" strokeWidth={1.6} aria-hidden="true" />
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

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  disabled={isDisabled}
                  onClick={() => void runFixtureUpload("po4422_slip_short.png", "delivery")}
                  className="min-h-[36px] py-1 underline underline-offset-2 text-sl-secondary hover:text-sl-brand disabled:opacity-50 transition-colors"
                >
                  {sampleLoading ? "Uploading sample…" : "Test upload with po4422_slip_short.png"}
                </button>
                <a
                  href={`${API_BASE}/api/v1/fixtures/po4422_slip_short.png`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[36px] inline-flex items-center py-1 text-xs text-sl-mute hover:text-sl-ink transition-colors whitespace-nowrap"
                >
                  Inspect file
                </a>
              </div>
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
                className={`group relative flex items-center justify-between gap-3 min-h-[64px] rounded-none border border-dashed px-4 py-3 transition-colors duration-150 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-sl-brand ${
                  isDisabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"
                } ${
                  draggingOver === "sitewalk"
                    ? "border-sl-brand bg-sl-brand-tint"
                    : "border-sl-hairline-strong bg-sl-recessed hover:border-sl-ink"
                }`}
              >
                <ReticleCorners active={draggingOver === "sitewalk"} />
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileAudio className="w-4 h-4 text-sl-brand shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-sl-ink">Drop or select site-walk audio (.wav)</div>
                    <div className="text-xs text-sl-mute">Hybrid transcription, 25 MB max</div>
                  </div>
                </div>
                <Upload className="w-4 h-4 text-sl-mute group-hover:text-sl-brand shrink-0 transition-colors" strokeWidth={1.6} aria-hidden="true" />
                <input
                  type="file"
                  accept="audio/wav,audio/*"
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
                <label htmlFor="walk-transcript-input" className="block text-xs font-medium text-sl-secondary">
                  Or paste site-walk transcript
                </label>
                <textarea
                  id="walk-transcript-input"
                  name="walk_transcript"
                  rows={3}
                  value={walkText}
                  onChange={(e) => setWalkText(e.target.value)}
                  className="w-full rounded-none border border-sl-hairline-strong bg-sl-surface px-3 py-2 text-base sm:text-xs text-sl-ink leading-relaxed outline-none transition-colors duration-150 focus:border-sl-ink"
                />
              </div>

              <Button
                variant="brand"
                disabled={isDisabled || !walkText.trim()}
                onClick={() => onSubmitTranscript(walkText)}
                className="w-full"
              >
                Extract cited actions
              </Button>
            </div>
          )}

          {activeTab === "warehouse" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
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
                  placeholder="SWB-M1, CH-4B, LUG-KIT-400A…"
                />
              </div>
              {suggestedTags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {suggestedTags.slice(0, 4).map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      disabled={isDisabled}
                      onClick={() => {
                        setMaterialQuery(tag);
                        onLocateMaterial(tag);
                      }}
                      className="min-h-[36px] px-2.5 py-1 rounded-none border border-sl-hairline-strong bg-sl-recessed hover:border-sl-ink font-semibold text-xs text-sl-ink tabular-figures transition-colors"
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              )}
              <Button
                type="submit"
                variant="brand"
                disabled={isDisabled || !materialQuery.trim()}
                className="w-full"
              >
                Find staging rack
              </Button>
            </form>
          )}
        </div>

        {sampleErr && (
          <p role="alert" className="text-xs text-sl-brand font-semibold">
            {sampleErr}
          </p>
        )}

        {preview && (
          <div className="flex items-center justify-between gap-2.5 rounded-none border border-sl-hairline-strong bg-sl-recessed p-2.5 text-xs">
            <div className="flex items-center gap-2.5 min-w-0">
              {preview.url ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={preview.url}
                    alt={`Preview of ${preview.name}`}
                    width={48}
                    height={48}
                    className="h-12 w-12 shrink-0 rounded-none border border-sl-hairline-strong object-cover bg-sl-surface"
                  />
                </>
              ) : (
                <span className="h-12 w-12 shrink-0 rounded-none border border-sl-hairline-strong bg-sl-surface flex items-center justify-center">
                  <FileAudio className="w-5 h-5 text-sl-brand" strokeWidth={1.6} aria-hidden="true" />
                </span>
              )}
              <div className="min-w-0 space-y-1">
                <div className="text-xs font-semibold text-sl-ink truncate">
                  {preview.name}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-sl-mute tabular-figures">
                  <span className="text-xs">{preview.sizeKb} KB</span>
                  <span
                    className={`inline-flex items-center rounded-none px-2 py-0.5 text-xs font-semibold border ${
                      busy
                        ? "border-sl-brand bg-sl-brand-tint text-sl-brand"
                        : hasResult
                          ? "border-sl-ink bg-sl-surface text-sl-ink"
                          : "border-sl-hairline-strong bg-sl-surface text-sl-mute"
                    }`}
                  >
                    {busy ? "verifying…" : hasResult ? "sanitized" : "selected"}
                  </span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPreview(null)}
              aria-label="Clear uploaded file preview"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-none border border-transparent text-sl-mute hover:text-sl-ink hover:border-sl-hairline-strong hover:bg-sl-surface transition-colors"
            >
              <X className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
