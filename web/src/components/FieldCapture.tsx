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
