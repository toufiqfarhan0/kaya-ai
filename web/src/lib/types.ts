export type ToolStatus = "OK" | "ACTION_REQUIRED" | "NEEDS_HUMAN_REVIEW" | "NO_MATCH" | "ERROR";

export interface Citation {
  source_type: string;
  doc_id: string;
  ref: string;
  url_or_path?: string | null;
}

export interface Discrepancy {
  code: string;
  severity: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
  observed: string;
  expected: string;
  estimated_rework_risk?: string | null;
}

export interface RecommendedAction {
  action: string;
  target: string;
  requires_approval: boolean;
  detail?: string | null;
}

export interface CandidateOption {
  entity_id: string;
  entity_type: string;
  label: string;
  score: number;
  zone_id?: string | null;
  po_id?: string | null;
}

export interface PrivacyAudit {
  faces_blurred: number;
  plates_blurred: number;
  pii_redacted: boolean;
  person_tracking_disabled: boolean;
  synthetic_actor_id?: string | null;
}

export interface Telemetry {
  models_used: string[];
  input_tokens: number;
  output_tokens: number;
  estimated_cost_usd: number;
  latency_ms: number;
  mode: "local" | "hybrid";
}

export interface SiteLensResponse {
  request_id: string;
  tool: string;
  project_id: string;
  status: ToolStatus;
  verdict: string;
  confidence: number;
  needs_human_review: boolean;
  handoff_id?: string | null;
  handoff_reason?: string | null;
  candidates: CandidateOption[];
  summary: string;
  matched_entities: Record<string, unknown>[];
  discrepancies: Discrepancy[];
  citations: Citation[];
  recommended_actions: RecommendedAction[];
  privacy_audit: PrivacyAudit;
  telemetry: Telemetry;
  evidence_hash: string;
}

export interface DrawingZone {
  zone_id: string;
  name: string;
  level: string;
  sheet: string;
  rev: string;
  grid: string;
  svg_file: string;
  pin_x: number;
  pin_y: number;
}

export interface ProjectSummary {
  project_id: string;
  name: string;
  location: string;
  zone_count: number;
  po_line_count: number;
  open_handoff_count: number;
}

export interface ProjectImportPayload {
  project_id: string;
  name: string;
  location: string;
  zones: Array<{
    zone_id: string;
    name: string;
    level: string;
    sheet?: string;
    rev?: string;
    grid?: string;
    svg_file?: string;
    pin_x?: number;
    pin_y?: number;
  }>;
  po_lines: Array<{
    po_id: string;
    vendor: string;
    csi_division?: string;
    po_status?: string;
    line_number?: number;
    sku?: string;
    asset_tag: string;
    model?: string;
    serial?: string;
    description: string;
    ordered_qty: number;
    previously_received_qty?: number;
    unit?: string;
    expected_zone_id: string;
    submittal_id?: string | null;
    expected_voltage?: string;
  }>;
  schedule?: Array<{
    activity_id: string;
    title: string;
    zone_id: string;
    linked_tags: string[];
    planned_finish: string;
    float_days: number;
    status: string;
  }>;
  warehouse?: Array<{
    inventory_id: string;
    asset_tag: string;
    po_id: string;
    po_line: number;
    storage_zone_id: string;
    rack_or_bay: string;
    status: string;
    target_zone_id: string;
    scheduled_activity_id: string;
  }>;
}

export interface ZoneStagedItem {
  inventory_id: string;
  asset_tag: string;
  po_id: string;
  rack_or_bay: string;
  status: string;
  target_zone_id: string;
  scheduled_activity_id: string;
}

export interface ZonePlannedPoItem {
  po_id: string;
  line_number: number;
  asset_tag: string;
  description: string;
  ordered_qty: number;
  previously_received_qty: number;
  po_status: string;
}

export interface ZoneScheduleActivity {
  activity_id: string;
  title: string;
  status: string;
  float_days: number;
  planned_finish: string;
}

export interface SiblingSheetZone {
  zone_id: string;
  name: string;
  grid: string;
  pin_x: number;
  pin_y: number;
}

export interface ZoneContext {
  zone_id: string;
  zone_name: string;
  level: string;
  sheet: string;
  grid: string;
  staged_here: ZoneStagedItem[];
  planned_po_items: ZonePlannedPoItem[];
  schedule_activities: ZoneScheduleActivity[];
  sibling_sheet_zones: SiblingSheetZone[];
}

export interface ProjectOverview {
  project_id: string;
  zones: DrawingZone[];
  po_lines: Record<string, unknown>[];
  schedule: Record<string, unknown>[];
  warehouse: Record<string, unknown>[];
  open_handoffs: Record<string, unknown>[];
  audit_ledger: Record<string, unknown>[];
}

export interface SubmittalParseResult {
  source_label: string;
  submittal_id: string;
  title: string;
  csi_division: string;
  status: string;
  page_count: number;
  model?: string | null;
  asset_tags: string[];
  key_specs: Record<string, unknown>;
  models_used: string[];
  pii_redacted: boolean;
  line_preview: string[];
}

export interface BimInspectResult {
  filename: string;
  schema: string;
  building: string;
  storeys: Array<{ name: string; elevation_m: number }>;
  space_count: number;
  spaces: Array<{ global_id: string; name: string }>;
  equipment_count: number;
  equipment: Array<{ global_id: string; ifc_class: string; name: string }>;
}
