# SiteLens: 9-slide pitch deck (Kaya AI Grand Challenge, Track 02)

*(Eight to ten slides per Round 1 rules. Pair `assets/sitelens-desktop.png` and `assets/sitelens-mobile.png` on Slides 4 and 7.)*

---

## Slide 1: Title
- **SiteLens:** Contextual intelligence for Amber
- Stopping wrong-floor installs, gate short-shipments, and lost site-walk decisions before rework happens
- Track 02: Contextual Intelligence
- Division: `[Student / Professional]`
- Team: `[Member 1 — Affiliation]`, `[Member 2 — Affiliation]`, `[Member 3 — Affiliation]`

## Slide 2: The \$50,000 wrong-floor mistake
- Rajesh, a site superintendent on a 12MW Navi Mumbai data center, watches a crane lift a 4-ton `Trane CGAM-120` chiller (`CH-4B`) into Level 3 Plant Room 302.
- The unit matches the approved model, but Drawing `M-401 Grid C4` puts it in the Level 4 North Penthouse.
- If the crew bolts it down first, the fix costs \$50k+ in crane re-rigging and adds 5 days to the critical path. Short gate deliveries and unlogged verbal updates pile on more delay.

## Slide 3: Why field teams skip existing tools
- Amber already holds every PO, submittal, drawing, and schedule, yet Amber cannot see the active job site.
- Superintendents and gate clerks have muddy gloves and 30 seconds to decide, not time to open six separate ERP, BIM, and PDF tools.
- Generic AI chatbots invent model numbers or PO lines when glare hides a nameplate or two panels share one room.

## Slide 4: Meet SiteLens
- One field web app (`http://127.0.0.1:3000/workbench`) paired with a **7-tool MCP server** (`stdio` and `streamable-http`) for Amber:
  1. Spatial equipment check (`verify_site_equipment`): photo compared to drawing pins (`WRONG_LOCATION_CRITICAL`) + submittal `key_specs`.
  2. Gate delivery reconciler (`reconcile_gate_delivery`): packing slip diff catching `-2 SHORT` before BOL sign-off.
  3. Voice site-walk ledger (`process_site_walk_audio`): `[mm:ss]` schedule updates paired with ambiguity flags.
  4. Warehouse locator (`locate_material`): staging rack (`WH-RACK-B04`) plus unstaged PO fallback & target install zone sheets.
  5. Zone context (`get_zone_context`): returns *"What else is here & planned next"* (staged items, expected POs, schedule float, nearby zones).
  6. Idempotent human handoff (`resolve_human_handoff`): one-click confirm or `"None of these / Flag for PM"` (`REJECT_FLAG`).
  7. Project index lookup (`list_projects`): discover active SQLite job sites.

## Slide 5: Architecture beyond a wrapper
- Privacy first: `PrivacySanitizer` blurs detected faces via OpenCV Haar cascades and scrubs PII to role IDs (`SUPT-01`, `DRIVER-ANON`, `PM-01`) before storage or VLM calls.
- Dual extraction: local `RapidOCR` bounding-box parser plus optional `gemini-3.5-flash-lite` (`SITELENS_MODE=hybrid`) with local offline fallback.
- Deterministic linker: `EntityLinker` queries only the project SQLite store (exact serial, tag, SKU, or 1-char fuzzy serial plus model).
- Auditable receipt: every response emits `SiteLensResponse` JSON signed with a SHA-256 `evidence_hash`.

## Slide 6: Hallucination and privacy guardrails
- Confidence gate (`< 0.78` triggers human review):
  - Blurry glare nameplate returns `AMBIGUOUS_HANDOFF` (`conf = 0.05`, `needs_human_review: true`).
  - Unindexed pump `PMP-999` returns `UNMATCHED_FLAG` without inventing a PO.
  - `"Schneider panel on Level 2"` returns `CONTAINS_AMBIGUITIES_REVIEW` (`LP-2A` vs `LP-2B` choices).
- Track 02 privacy: zero worker tracking, synthetic role IDs throughout, and idempotent human sign-off guarded by `idempotency_key`.

## Slide 7: Live product screens & testing paths
- Desktop cockpit (`assets/sitelens-desktop.png`): plain-English **What to do next** (`Who / When / Action`), `M-301` (`FOUND HERE`) vs `M-401` (`SPECIFIED SPOT`) CAD pins, **What else is here & planned next** (`ZoneContextCard`), and cited PO/Submittal/OCR sources.
- Mobile view (`assets/sitelens-mobile.png`): `390px` field capture (`Take camera photo`, `Choose photo from device`, quick-note presets, voice dictation) plus the responsive Amber MCP JSON drawer.
- **Live Samples Category + Real Photos:** 6 seeded `Project Horizon` scenarios prove immediate deterministic accuracy; any user can also test real camera or Google-searched nameplate photos (`PNG`/`JPEG`/`WEBP` ≤ 10 MB) either against unindexed safety (`UNMATCHED_FLAG`) or against their own site via **`+ Import project → Quick-add jobsite form`**.

## Slide 8: Measured rigor and cost
- End-to-end verified across `ruff`, `mypy --strict` (`25` files), `46` `pytest` tests (`85%` cov), `14` Vitest specs, `2` Playwright E2E checks (`1440px` + `390px` zero overflow), `4/4` `100x verify` invariants, and `7/7` **Live Samples Category** benchmark runs.
- Hybrid mode (`gemini-3.5-flash-lite` + `rapidocr-en-v4`) records exact token usage and cost (`$0.10` / 1M input, `$0.40` / 1M output tokens) inside `telemetry.estimated_cost_usd`.
- Local offline mode runs at `\$0.00` per check with no cloud dependency (`ocr_ready: true` at startup).

## Slide 9: Round 2 and production roadmap
- Round 2 (Dec 12–17): connect directly to Amber's live project graph and Procore or Autodesk BIM webhooks, and add smart-glasses RTSP sampling.
- Production: roll out across Indian Tier-III data center builds for gate receiving and MEP commissioning.
- Links: `[Insert Deployed Vercel URL]` and `[Insert GitHub Repo URL]`.
