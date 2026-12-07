# SiteLens: 9-Slide Pitch Deck (Kaya AI Grand Challenge, Track 02)

*(Eight to nine slides matching `http://127.0.0.1:3000/pitch`. Pair `assets/sitelens-desktop.png`, `assets/sitelens-mobile.png`, and `assets/sitelens-workflows.png` where presenting externally.)*

---

## Slide 1: Title
- **SiteLens:** Closing the last-mile blind spot between Amber and the physical jobsite
- Stopping wrong-floor installs, signed short deliveries, and lost site-walk decisions before rework locks in across \$100B+ data center & critical infrastructure builds
- Track 02: Contextual Intelligence
- Division: `[Student / Professional]` *(fill before Devpost submission)*
- Team: `[Member 1 — College/Company]`, `[Member 2 — College/Company]` *(fill before Devpost submission)*

## Slide 2: One Missed Check Costs \$50,000+ and Weeks of Delay
- **Inside the building:** A crane lowers a 4-ton `Trane CGAM-120` chiller (`CH-4B`) into Level 3 Room 302. Drawing `M-401 Grid C4` actually specifies **Level 4 North Penthouse** (`PO-4419 Line 3`). Bolting before checking wastes \$50k+ in crane re-rigging and slips the critical path 5 days.
- **At the delivery gate:** Drivers unload pallets at Gate B while `2` of `6` `400A Neutral Lug Kits` stay missing on `PO-4422`, and spoken site-walk decisions never reach Amber's schedule log.

## Slide 3: Office Software Knows the Plan — Crews Have 30 Seconds in Muddy Gloves
- Amber already knows every purchase order, submittal, drawing, and schedule, yet cannot see the physical site.
- Superintendents and gate clerks do not have time to search six folders before signing a slip or waving in a crane lift.
- Normal AI chatbots make a dangerous mistake: when glare hides a nameplate or two electrical panels look similar, they guess an answer instead of pausing to ask a person.

## Slide 4: Meet SiteLens
- One easy web workbench (`http://127.0.0.1:3000/workbench`) and **7 matching tools for Amber** (`stdio` and `streamable-http` on `:8001`):
  1. **Check gear (`verify_site_equipment`):** Snap a photo or QR sticker to compare against POs, submittals, 2D CAD sheets, rotatable 3D Isometric map, and live `IFC4` 3D BIM.
  2. **Check deliveries (`reconcile_gate_delivery`):** Upload a photo or `.pdf` packing slip (`docling-parse`) to catch shortages before signing the Bill of Lading.
  3. **Read voice memos (`process_site_walk_audio`):** Offline `faster-whisper` + acoustic speaker diarizer turn walkdowns into `[mm:ss]` schedule updates and pause when two items tie (`LP-2A` vs. `LP-2B`).
  4. **Find & inspect in 3D (`locate_material` + `get_zone_context`):** Pinpoint warehouse racks (`WH-RACK-B04`), nearby staged items, expected POs, and cross-floor 3D routes.

## Slide 5: Simple Input In, Signed Proof Out
- **Give any site clue:** Nameplate photo / QR code, delivery slip PNG or PDF, `.wav`/`.mp3`/`.m4a` walkdown recording, or engineering submittal PDF / `.ifc` 3D file.
- **Get back `SiteLensResponse`:** Clear verdict + exact PO/drawing citations + 3D Isometric / `IFC4` BIM twin + clear **Who / When / Action** crew steps + tamper-proof `sha256` receipt (`$0.00` offline).

## Slide 6: Six Steps Without Guessing
1. **Capture:** Phone camera, PDF slip/brochure, audio note, or quick-add project form (`15` seconds, zero JSON).
2. **Privacy firewall (`PrivacySanitizer`):** Local OpenCV `YuNet` ONNX + Haar blurs worker faces, strips EXIF metadata, and `spaCy` NER (`en_core_web_sm`) replaces personal names/contacts with role tokens (`SUPT-01`, `ELEC-LEAD-02`, `DRIVER-ANON`).
3. **Offline readers:** `RapidOCR` (CLAHE contrast recovery + `0°/90°/270°` rotation + `0/O`, `1/I/l` normalization + `QRCodeDetector`), `IBM docling-parse` PDF tables, and `faster-whisper` (`tiny.en` `int8`) + spectral diarizer.
4. **Closed-world SQLite + 3D BIM:** Links strictly against the active project's indexed records across **4 seeded multi-sector jobsites** (`Project Horizon`, `Meridian Terminal 2`, `Aurora Cleanroom Fab`, `Sahyadri ICU`), plus dynamic `IfcOpenShell` `IFC4` BIM generation.
5. **0.78 confidence gate:** Any low-confidence (`0.05` glare), unindexed (`PMP-999`), or tied (`LP-2A` vs `LP-2B`) check pauses cleanly for human review with atomic `idempotency_key` replay lock.
6. **Amber MCP & crew action:** Identical JSON receipt over REST and all 7 Amber MCP tools, plus one-click `Export NCR hold (.md)` and `Copy OS&D hold`.

## Slide 7: Live Product & Everyday Onboarding
- **Live Samples:** 6 one-tap scenarios on `Project Horizon` plus `SWB-M1` Locate across `3D + 2D Split`, `3D Isometric`, `3D BIM (.ifc)`, and `2D CAD`.
- **Real Phone / Google Images & Submittal PDFs:** Upload any real machine photo (`UNMATCHED_FLAG` protection on unknown gear), parse any real `.pdf` submittal offline via **Parse submittal .pdf**, or add your own site in **Quick-add jobsite form** without writing JSON.

## Slide 8: Multi-Sector Production Readiness & Zero Cost Offline
- Verified across **`ruff` (`0` warnings)**, **`mypy --strict`**, **`62` `pytest` tests**, **`17` Vitest specs**, **Playwright E2E (`1440px` + `390px`, plus 11-step brand-new project/PDF/WAV/BIM upload verification)**, **`7/7` `100x verify` invariants** (`verify/ledger.tsv`), **`python examples/amber_mcp_demo.py`**, and **`7 + 5` stress benchmark (`100%` exact match, `0.0%` false positives)**.
- Offline local mode runs at **`$0.00` per check** (`ocr_ready: true`); optional hybrid mode (`gemini-3.5-flash-lite`) tracks exact token cost inside `telemetry.estimated_cost_usd`.

## Slide 9: Round 2 & Built for Tomorrow's Job Site
- **Round 2:** Live Procore / Autodesk BIM webhooks, smart-glasses RTSP frame sampling, and direct multi-project sync inside Amber's procurement workflow.
- **Links:** Local workbench at `http://127.0.0.1:3000` (Docker / Render + Vercel templates included) and `[Insert GitHub Repo URL]` *(fill before Devpost submission)*.
