"use client";

import React from "react";
import { CalendarClock, Layers, Package } from "lucide-react";
import type {
  SiteLensResponse,
  ZoneContext,
  ZonePlannedPoItem,
  ZoneScheduleActivity,
  ZoneStagedItem,
} from "@/lib/types";

interface Props {
  result: SiteLensResponse;
  fetchedZoneContext?: ZoneContext | null;
}

function asArray<T>(val: unknown): T[] {
  return Array.isArray(val) ? (val as T[]) : [];
}

interface TaggedStagedItem extends ZoneStagedItem {
  _zoneTag?: string;
}

interface TaggedPlannedItem extends ZonePlannedPoItem {
  _zoneTag?: string;
}

interface TaggedScheduleItem extends ZoneScheduleActivity {
  _zoneTag?: string;
}

function asZoneContext(val: unknown): ZoneContext | null {
  if (!val || typeof val !== "object") return null;
  const obj = val as Record<string, unknown>;
  if (typeof obj.zone_id !== "string" && typeof obj.zone_name !== "string") return null;
  const sibRaw = Array.isArray(obj.sibling_sheet_zones) ? obj.sibling_sheet_zones : [];
  return {
    zone_id: String(obj.zone_id ?? ""),
    zone_name: String(obj.zone_name ?? obj.zone_id ?? ""),
    level: String(obj.level ?? ""),
    sheet: String(obj.sheet ?? ""),
    grid: String(obj.grid ?? ""),
    staged_here: asArray<ZoneStagedItem>(obj.staged_here),
    planned_po_items: asArray<ZonePlannedPoItem>(obj.planned_po_items),
    schedule_activities: asArray<ZoneScheduleActivity>(obj.schedule_activities),
    sibling_sheet_zones: sibRaw as ZoneContext["sibling_sheet_zones"],
  };
}

export function ZoneContextCard({ result, fetchedZoneContext = null }: Props) {
  const entities = result.matched_entities ?? [];
  const entity = entities[0];
  if (!entity) return null;

  const nearbyInStorage = asArray<ZoneStagedItem>(entity.nearby_in_storage_zone);
  const sameTargetItems = asArray<ZonePlannedPoItem>(entity.same_target_zone_items);
  const zoneActivities = asArray<ZoneScheduleActivity>(entity.zone_schedule_activities);
  const obsCtx = asZoneContext(entity.observed_zone_context);
  const expCtx = asZoneContext(entity.expected_zone_context) ?? fetchedZoneContext;

  // Delivery reconciliation rows carry receiving_zone_context & target_zone_context
  const recRow = entities.find((m) => m.receiving_zone_context) ?? entity;
  const tgtRow = entities.find((m) => m.target_zone_context) ?? entity;
  const recCtx = asZoneContext(recRow.receiving_zone_context);
  const tgtCtx = asZoneContext(tgtRow.target_zone_context);

  const primaryCtx = expCtx ?? tgtCtx;
  const secondaryCtx = obsCtx && obsCtx.zone_id !== primaryCtx?.zone_id ? obsCtx : recCtx && recCtx.zone_id !== primaryCtx?.zone_id ? recCtx : null;

  const stagedItems: TaggedStagedItem[] =
    nearbyInStorage.length > 0
      ? nearbyInStorage
      : [
          ...(secondaryCtx?.staged_here.map((item) => ({ ...item, _zoneTag: secondaryCtx.zone_id })) ?? []),
          ...(primaryCtx?.staged_here.map((item) => ({ ...item, _zoneTag: primaryCtx.zone_id })) ?? []),
        ];

  const plannedItems: TaggedPlannedItem[] =
    sameTargetItems.length > 0
      ? sameTargetItems
      : [
          ...(primaryCtx?.planned_po_items.map((item) => ({ ...item, _zoneTag: primaryCtx.zone_id })) ?? []),
          ...(secondaryCtx?.planned_po_items.map((item) => ({ ...item, _zoneTag: secondaryCtx.zone_id })) ?? []),
        ];

  const scheduleActivities: TaggedScheduleItem[] =
    zoneActivities.length > 0
      ? zoneActivities
      : [
          ...(primaryCtx?.schedule_activities.map((item) => ({ ...item, _zoneTag: primaryCtx.zone_id })) ?? []),
          ...(secondaryCtx?.schedule_activities.map((item) => ({ ...item, _zoneTag: secondaryCtx.zone_id })) ?? []),
        ];

  const rawSiblings = asArray<{ zone_id?: string; name?: string; grid?: string }>(entity.sibling_sheet_zones);
  const siblingZones =
    rawSiblings.length > 0
      ? rawSiblings
      : [...(primaryCtx?.sibling_sheet_zones ?? []), ...(secondaryCtx?.sibling_sheet_zones ?? [])];

  const hasAnyContent =
    stagedItems.length > 0 || plannedItems.length > 0 || scheduleActivities.length > 0;

  if (!hasAnyContent) return null;

  const contextLabel = [secondaryCtx?.zone_id, primaryCtx?.zone_id]
    .filter(Boolean)
    .filter((v, idx, arr) => arr.indexOf(v) === idx)
    .join(" vs. ") || String(entity.target_zone_id ?? entity.expected_zone ?? entity.storage_zone_id ?? "");

  const visibleColumnCount =
    (stagedItems.length > 0 ? 1 : 0) +
    (plannedItems.length > 0 ? 1 : 0) +
    (scheduleActivities.length > 0 ? 1 : 0);
  const gridColsClass =
    visibleColumnCount >= 3
      ? "md:grid-cols-3"
      : visibleColumnCount === 2
        ? "md:grid-cols-2"
        : "md:grid-cols-1";

  return (
    <section
      aria-label="What else is here and planned next"
      className="p-4 sm:p-5 space-y-3.5 min-w-0 bg-sl-surface"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <Layers className="w-4 h-4 text-sl-brand shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <h2 className="text-sm font-medium text-sl-ink">
            What else is here &amp; planned next
          </h2>
        </div>
        {contextLabel && (
          <span className="tabular-figures text-xs px-2.5 py-0.5 rounded-stock border border-sl-hairline bg-sl-recessed text-sl-secondary font-medium">
            {contextLabel}
          </span>
        )}
      </div>

      <div className={`grid grid-cols-1 ${gridColsClass} gap-3 min-w-0`}>
        {stagedItems.length > 0 && (
          <div className="rounded-inner border border-sl-hairline-strong bg-sl-recessed p-3.5 space-y-2 min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-sl-ink">
              <Package className="w-3.5 h-3.5 text-sl-brand shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>Nearby in storage zone</span>
            </div>
            <ul className="space-y-1.5 text-xs">
              {stagedItems.slice(0, 4).map((item, i) => (
                <li
                  key={`${item.inventory_id || item.asset_tag}-${i}`}
                  className="rounded-stock bg-sl-surface border border-sl-hairline px-2.5 py-2 space-y-0.5 min-w-0"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sl-ink tabular-figures truncate">
                      {item.asset_tag}
                    </span>
                    <span className="text-sl-mute tabular-figures shrink-0">{item.rack_or_bay}</span>
                  </div>
                  <div className="text-sl-secondary tabular-figures truncate">
                    {item.po_id} · {item.status}
                    {item._zoneTag ? ` · ${item._zoneTag}` : ""}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {plannedItems.length > 0 && (
          <div className="rounded-inner border border-sl-hairline-strong bg-sl-recessed p-3.5 space-y-2 min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-sl-ink">
              <Layers className="w-3.5 h-3.5 text-sl-brand shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>Also planned for target zone</span>
            </div>
            <ul className="space-y-1.5 text-xs">
              {plannedItems.slice(0, 4).map((item, i) => (
                <li
                  key={`${item.po_id}-${item.line_number}-${item.asset_tag}-${i}`}
                  className="rounded-stock bg-sl-surface border border-sl-hairline px-2.5 py-2 space-y-0.5 min-w-0"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sl-ink tabular-figures truncate">
                      {item.asset_tag}
                    </span>
                    <span className="text-sl-mute tabular-figures shrink-0">
                      {item.previously_received_qty}/{item.ordered_qty}
                    </span>
                  </div>
                  <div className="text-sl-secondary break-words">
                    {item.description}
                    {item._zoneTag ? ` (${item._zoneTag})` : ""}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {scheduleActivities.length > 0 && (
          <div className="rounded-inner border border-sl-hairline-strong bg-sl-recessed p-3.5 space-y-2 min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-sl-ink">
              <CalendarClock className="w-3.5 h-3.5 text-sl-brand shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>Planned next on schedule</span>
            </div>
            <ul className="space-y-1.5 text-xs">
              {scheduleActivities.slice(0, 4).map((act, i) => (
                <li
                  key={`${act.activity_id}-${i}`}
                  className="rounded-stock bg-sl-surface border border-sl-hairline px-2.5 py-2 space-y-0.5 min-w-0"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sl-ink tabular-figures">
                      {act.activity_id}
                    </span>
                    <span className="text-sl-mute tabular-figures shrink-0">
                      {act.float_days}d float
                    </span>
                  </div>
                  <div className="text-sl-secondary break-words">{act.title}</div>
                  <div className="text-sl-mute tabular-figures">
                    Target {act.planned_finish} · {act.status}
                    {act._zoneTag ? ` · ${act._zoneTag}` : ""}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {siblingZones.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-sl-mute">
          <span className="font-medium text-sl-secondary">Nearby on CAD sheet:</span>
          {siblingZones.slice(0, 4).map((sib, idx) => (
            <span
              key={`${sib.zone_id ?? idx}`}
              className="px-2 py-0.5 rounded-stock border border-sl-hairline bg-sl-recessed text-sl-ink tabular-figures"
            >
              {sib.zone_id}
              {sib.grid ? ` (Grid ${sib.grid})` : ""}
            </span>
          ))}
        </div>
      )}
    </section>
  );
}
