import type {
  BimInspectResult,
  ProjectImportPayload,
  ProjectOverview,
  ProjectSummary,
  SiteLensResponse,
  SubmittalParseResult,
  ZoneContext,
  ZonePlannedPoItem,
  ZoneScheduleActivity,
  ZoneStagedItem,
  SiblingSheetZone,
} from "./types";

export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://127.0.0.1:8000";

async function parseOrThrow<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const text = await res.text();
    let detailMsg: string | null = null;
    try {
      const parsed = JSON.parse(text) as { detail?: unknown };
      if (parsed && typeof parsed.detail === "string") {
        detailMsg = parsed.detail;
      } else if (parsed && Array.isArray(parsed.detail)) {
        const formatted = parsed.detail
          .map((item) => {
            if (!item || typeof item !== "object") return String(item);
            const rec = item as { loc?: unknown; msg?: unknown };
            const loc = Array.isArray(rec.loc) ? rec.loc.slice(-2).join(".") : "";
            return loc ? `${loc}: ${String(rec.msg ?? "invalid")}` : String(rec.msg ?? "invalid");
          })
          .filter(Boolean);
        if (formatted.length > 0) detailMsg = formatted.join("; ");
      }
    } catch {
      // Non-JSON response body
    }
    throw new Error(detailMsg ?? (text || `Request failed with status ${res.status}`));
  }
  return (await res.json()) as T;
}

export function splitTranscriptMemoSegments(transcriptText: string): Array<{
  start_ms: number;
  end_ms: number;
  speaker: string;
  text: string;
}> {
  const normalized = transcriptText.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];

  const rawLines = normalized
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  for (const line of rawLines) {
    const sentences = line
      .split(/(?<=[.!?])\s+(?=[A-Z0-9[])/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (sentences.length > 0) {
      chunks.push(...sentences);
    } else {
      chunks.push(line);
    }
  }

  return chunks.map((chunk, idx) => {
    const hasPrefix = /^\[Note\s+\d+\]/i.test(chunk);
    return {
      start_ms: idx * 8000,
      end_ms: (idx + 1) * 8000,
      speaker: "SUPT-01",
      text: hasPrefix ? chunk : `[Note ${idx + 1}] ${chunk}`,
    };
  });
}

export async function fetchSampleFixtureFile(
  filename: string,
  mimeType: string,
  signal?: AbortSignal
): Promise<File> {
  const res = await fetch(`${API_BASE}/api/v1/fixtures/${encodeURIComponent(filename)}`, {
    signal,
  });
  if (!res.ok) {
    throw new Error(`Sample fixture ${filename} unavailable (${res.status})`);
  }
  const blob = await res.blob();
  return new File([blob], filename, { type: mimeType });
}

export async function listProjects(): Promise<ProjectSummary[]> {
  const res = await fetch(`${API_BASE}/api/v1/projects`, { cache: "no-store" });
  return parseOrThrow<ProjectSummary[]>(res);
}

export async function importProjectBundle(payload: ProjectImportPayload): Promise<ProjectSummary> {
  const res = await fetch(`${API_BASE}/api/v1/projects/import`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseOrThrow<ProjectSummary>(res);
}

export async function fetchOverview(
  projectId = "PROJ-HORIZON-DC1",
  signal?: AbortSignal
): Promise<ProjectOverview> {
  const res = await fetch(`${API_BASE}/api/v1/project/${encodeURIComponent(projectId)}/overview`, {
    cache: "no-store",
    signal,
  });
  return parseOrThrow<ProjectOverview>(res);
}

function buildZoneContextFromOverview(overview: ProjectOverview, zoneId: string): ZoneContext {
  const upperZone = zoneId.toUpperCase();
  const matchedZone = overview.zones.find((z) => z.zone_id.toUpperCase() === upperZone);

  const staged_here: ZoneStagedItem[] = overview.warehouse
    .filter((w) => String(w.storage_zone_id ?? "").toUpperCase() === upperZone)
    .map((w) => ({
      inventory_id: String(w.inventory_id ?? ""),
      asset_tag: String(w.asset_tag ?? ""),
      po_id: String(w.po_id ?? ""),
      rack_or_bay: String(w.rack_or_bay ?? ""),
      status: String(w.status ?? ""),
      target_zone_id: String(w.target_zone_id ?? ""),
      scheduled_activity_id: String(w.scheduled_activity_id ?? ""),
    }));

  const planned_po_items: ZonePlannedPoItem[] = overview.po_lines
    .filter((r) => String(r.expected_zone_id ?? "").toUpperCase() === upperZone)
    .map((r) => ({
      po_id: String(r.po_id ?? ""),
      line_number: Number(r.line_number ?? 1),
      asset_tag: String(r.asset_tag ?? ""),
      description: String(r.description ?? ""),
      ordered_qty: Number(r.ordered_qty ?? 0),
      previously_received_qty: Number(r.previously_received_qty ?? 0),
      po_status: String(r.po_status ?? ""),
    }));

  const schedule_activities: ZoneScheduleActivity[] = overview.schedule
    .filter((a) => String(a.zone_id ?? "").toUpperCase() === upperZone)
    .map((a) => ({
      activity_id: String(a.activity_id ?? ""),
      title: String(a.title ?? ""),
      status: String(a.status ?? ""),
      float_days: Number(a.float_days ?? 0),
      planned_finish: String(a.planned_finish ?? ""),
    }));

  const sibling_sheet_zones: SiblingSheetZone[] = matchedZone
    ? overview.zones
        .filter((z) => z.sheet === matchedZone.sheet && z.zone_id !== matchedZone.zone_id)
        .map((z) => ({
          zone_id: z.zone_id,
          name: z.name,
          grid: z.grid,
          pin_x: z.pin_x,
          pin_y: z.pin_y,
        }))
    : [];

  return {
    zone_id: matchedZone?.zone_id ?? zoneId,
    zone_name: matchedZone?.name ?? zoneId,
    level: matchedZone?.level ?? "",
    sheet: matchedZone?.sheet ?? "",
    grid: matchedZone?.grid ?? "",
    staged_here,
    planned_po_items,
    schedule_activities,
    sibling_sheet_zones,
  };
}

export async function fetchZoneContext(
  projectId = "PROJ-HORIZON-DC1",
  zoneId: string,
  signal?: AbortSignal
): Promise<ZoneContext> {
  const res = await fetch(
    `${API_BASE}/api/v1/zone/${encodeURIComponent(projectId)}/${encodeURIComponent(zoneId)}/context`,
    { cache: "no-store", signal }
  );
  if (res.status === 404) {
    const overview = await fetchOverview(projectId, signal);
    return buildZoneContextFromOverview(overview, zoneId);
  }
  const payload = await parseOrThrow<ZoneContext | SiteLensResponse>(res);
  if ("matched_entities" in payload && Array.isArray(payload.matched_entities) && payload.matched_entities[0]) {
    const raw = payload.matched_entities[0] as Record<string, unknown>;
    return {
      zone_id: String(raw.zone_id ?? zoneId),
      zone_name: String(raw.zone_name ?? raw.zone_id ?? zoneId),
      level: String(raw.level ?? ""),
      sheet: String(raw.sheet ?? ""),
      grid: String(raw.grid ?? ""),
      staged_here: Array.isArray(raw.staged_here) ? (raw.staged_here as ZoneContext["staged_here"]) : [],
      planned_po_items: Array.isArray(raw.planned_po_items)
        ? (raw.planned_po_items as ZoneContext["planned_po_items"])
        : [],
      schedule_activities: Array.isArray(raw.schedule_activities)
        ? (raw.schedule_activities as ZoneContext["schedule_activities"])
        : [],
      sibling_sheet_zones: Array.isArray(raw.sibling_sheet_zones)
        ? (raw.sibling_sheet_zones as ZoneContext["sibling_sheet_zones"])
        : [],
    };
  }
  return payload as ZoneContext;
}

export async function fetchHealth(): Promise<{ status: string; mode: "local" | "hybrid"; projects_indexed: number }> {
  const res = await fetch(`${API_BASE}/api/v1/health`, { cache: "no-store" });
  return parseOrThrow<{ status: string; mode: "local" | "hybrid"; projects_indexed: number }>(res);
}

export async function runDemoScenario(
  scenarioId: string,
  signal?: AbortSignal
): Promise<SiteLensResponse> {
  const res = await fetch(`${API_BASE}/api/v1/demo/${encodeURIComponent(scenarioId)}`, {
    method: "POST",
    signal,
  });
  return parseOrThrow<SiteLensResponse>(res);
}

export async function uploadEquipmentPhoto(
  file: File,
  observedZoneHint?: string,
  qrText?: string,
  projectId = "PROJ-HORIZON-DC1",
  signal?: AbortSignal
): Promise<SiteLensResponse> {
  const form = new FormData();
  form.append("file", file);
  form.append("project_id", projectId);
  if (observedZoneHint) form.append("observed_zone_hint", observedZoneHint);
  if (qrText) form.append("qr_text", qrText);
  const res = await fetch(`${API_BASE}/api/v1/verify-equipment/upload`, {
    method: "POST",
    body: form,
    signal,
  });
  return parseOrThrow<SiteLensResponse>(res);
}

export async function uploadPackingSlip(
  file: File,
  poNumberHint?: string,
  projectId = "PROJ-HORIZON-DC1",
  signal?: AbortSignal
): Promise<SiteLensResponse> {
  const form = new FormData();
  form.append("file", file);
  form.append("project_id", projectId);
  if (poNumberHint) form.append("po_number_hint", poNumberHint);
  form.append("driver_id", "DRIVER-07");
  const res = await fetch(`${API_BASE}/api/v1/reconcile-delivery/upload`, {
    method: "POST",
    body: form,
    signal,
  });
  return parseOrThrow<SiteLensResponse>(res);
}

export async function uploadSiteWalkAudio(
  file: File,
  projectId = "PROJ-HORIZON-DC1",
  signal?: AbortSignal
): Promise<SiteLensResponse> {
  const form = new FormData();
  form.append("file", file);
  form.append("project_id", projectId);
  form.append("speaker_role", "SUPT-01");
  const res = await fetch(`${API_BASE}/api/v1/process-site-walk/upload`, {
    method: "POST",
    body: form,
    signal,
  });
  return parseOrThrow<SiteLensResponse>(res);
}

export async function processTranscriptMemo(
  transcriptText: string,
  projectId = "PROJ-HORIZON-DC1",
  signal?: AbortSignal
): Promise<SiteLensResponse> {
  const segments = splitTranscriptMemoSegments(transcriptText);
  const payload = JSON.stringify(
    segments.length > 0
      ? segments
      : [{ start_ms: 0, end_ms: 8000, speaker: "SUPT-01", text: `[Note 1] ${transcriptText}` }]
  );
  const res = await fetch(`${API_BASE}/api/v1/process-site-walk`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      project_id: projectId,
      audio_path_or_b64: payload,
      speaker_role: "SUPT-01",
    }),
    signal,
  });
  return parseOrThrow<SiteLensResponse>(res);
}

export async function locateMaterial(
  query: string,
  projectId = "PROJ-HORIZON-DC1",
  signal?: AbortSignal
): Promise<SiteLensResponse> {
  const res = await fetch(
    `${API_BASE}/api/v1/locate-material?project_id=${encodeURIComponent(projectId)}&query=${encodeURIComponent(query)}`,
    { signal }
  );
  return parseOrThrow<SiteLensResponse>(res);
}

export async function resolveHandoff(
  handoffId: string,
  selectedEntityId: string,
  decision: "APPROVE_MATCH" | "REJECT_FLAG" | "CONFIRM_LOCATION" | "CONFIRM_ACTION"
): Promise<SiteLensResponse> {
  const res = await fetch(`${API_BASE}/api/v1/resolve-handoff`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      handoff_id: handoffId,
      selected_entity_id: selectedEntityId,
      decision,
      reviewer_role: "PM-01",
      idempotency_key: `ui-${handoffId}-${selectedEntityId}`,
    }),
  });
  return parseOrThrow<SiteLensResponse>(res);
}

export function getProjectBimUrl(projectId: string): string {
  return `${API_BASE}/api/v1/project/${encodeURIComponent(projectId)}/bim.ifc`;
}

export async function parseSubmittalPdf(file: File, signal?: AbortSignal): Promise<SubmittalParseResult> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(`${API_BASE}/api/v1/submittals/parse`, {
    method: "POST",
    body: form,
    signal,
  });
  return parseOrThrow<SubmittalParseResult>(res);
}

export async function inspectBimModel(file: File, signal?: AbortSignal): Promise<BimInspectResult> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(`${API_BASE}/api/v1/bim/inspect`, {
    method: "POST",
    body: form,
    signal,
  });
  return parseOrThrow<BimInspectResult>(res);
}
