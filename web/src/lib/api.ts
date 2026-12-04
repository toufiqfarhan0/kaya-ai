import type {
  ProjectImportPayload,
  ProjectOverview,
  ProjectSummary,
  SiteLensResponse,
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

export async function fetchSampleFixtureFile(
  filename: string,
  mimeType: string
): Promise<File> {
  const res = await fetch(`${API_BASE}/api/v1/fixtures/${encodeURIComponent(filename)}`);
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

export async function fetchOverview(projectId = "PROJ-HORIZON-DC1"): Promise<ProjectOverview> {
  const res = await fetch(`${API_BASE}/api/v1/project/${encodeURIComponent(projectId)}/overview`, {
    cache: "no-store",
  });
  return parseOrThrow<ProjectOverview>(res);
}

export async function fetchHealth(): Promise<{ status: string; mode: "local" | "hybrid"; projects_indexed: number }> {
  const res = await fetch(`${API_BASE}/api/v1/health`, { cache: "no-store" });
  return parseOrThrow<{ status: string; mode: "local" | "hybrid"; projects_indexed: number }>(res);
}

export async function runDemoScenario(scenarioId: string): Promise<SiteLensResponse> {
  const res = await fetch(`${API_BASE}/api/v1/demo/${encodeURIComponent(scenarioId)}`, {
    method: "POST",
  });
  return parseOrThrow<SiteLensResponse>(res);
}

export async function uploadEquipmentPhoto(
  file: File,
  observedZoneHint?: string,
  qrText?: string,
  projectId = "PROJ-HORIZON-DC1"
): Promise<SiteLensResponse> {
  const form = new FormData();
  form.append("file", file);
  form.append("project_id", projectId);
  if (observedZoneHint) form.append("observed_zone_hint", observedZoneHint);
  if (qrText) form.append("qr_text", qrText);
  const res = await fetch(`${API_BASE}/api/v1/verify-equipment/upload`, {
    method: "POST",
    body: form,
  });
  return parseOrThrow<SiteLensResponse>(res);
}

export async function uploadPackingSlip(
  file: File,
  poNumberHint?: string,
  projectId = "PROJ-HORIZON-DC1"
): Promise<SiteLensResponse> {
  const form = new FormData();
  form.append("file", file);
  form.append("project_id", projectId);
  if (poNumberHint) form.append("po_number_hint", poNumberHint);
  form.append("driver_id", "DRIVER-07");
  const res = await fetch(`${API_BASE}/api/v1/reconcile-delivery/upload`, {
    method: "POST",
    body: form,
  });
  return parseOrThrow<SiteLensResponse>(res);
}

export async function uploadSiteWalkAudio(
  file: File,
  projectId = "PROJ-HORIZON-DC1"
): Promise<SiteLensResponse> {
  const form = new FormData();
  form.append("file", file);
  form.append("project_id", projectId);
  form.append("speaker_role", "SUPT-01");
  const res = await fetch(`${API_BASE}/api/v1/process-site-walk/upload`, {
    method: "POST",
    body: form,
  });
  return parseOrThrow<SiteLensResponse>(res);
}

export async function processTranscriptMemo(
  transcriptText: string,
  projectId = "PROJ-HORIZON-DC1"
): Promise<SiteLensResponse> {
  const payload = JSON.stringify([
    { start_ms: 0, end_ms: 8000, speaker: "SUPT-01", text: transcriptText },
  ]);
  const res = await fetch(`${API_BASE}/api/v1/process-site-walk`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      project_id: projectId,
      audio_path_or_b64: payload,
      speaker_role: "SUPT-01",
    }),
  });
  return parseOrThrow<SiteLensResponse>(res);
}

export async function locateMaterial(
  query: string,
  projectId = "PROJ-HORIZON-DC1"
): Promise<SiteLensResponse> {
  const res = await fetch(
    `${API_BASE}/api/v1/locate-material?project_id=${encodeURIComponent(projectId)}&query=${encodeURIComponent(query)}`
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
