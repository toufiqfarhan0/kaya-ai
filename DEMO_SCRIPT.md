# SiteLens: Round 1 demo video script (under 5 minutes)

Prep before recording:
1. Run `.\run.ps1` (ensure `.env` has `SITELENS_MODE=hybrid` or `local`, and `http://127.0.0.1:3000/?demo=1` loads cleanly).
2. Keep a terminal ready to show `pytest` and MCP `stdio` output, and keep `McpInspectorDrawer` ready to expand.

---

### 0:00 – 0:35 | Hook and problem statement
- Visual: Start on Slide 2 or a split view of Project Horizon POs and drawings, then open `http://127.0.0.1:3000/?demo=1`.
- Say: *"On a 12MW data center build, bolting a 4-ton chiller onto Level 3 instead of Level 4 costs \$50,000 in crane rework. Amber already holds every PO, drawing, and schedule. SiteLens gives Amber eyes and ears on site so crews get cited answers in seconds."*

### 0:35 – 1:45 | Live demo 1: spatial check (`CH-4B` in Room 302)
- Action: Point at the auto-loaded **Chiller CH-4B in Room 302** result (or click that preset button).
- Show:
  - Headline banner **Critical Hold — Equipment Found on Wrong Floor** with badge `WRONG_LOCATION_CRITICAL` (`96%` confidence).
  - Side-by-side blueprint SVGs: **FOUND HERE** on `M-301 / L3-PLANT-302` compared to **SPECIFIED SPOT** on `M-401 Grid C4 / L4-PENTHOUSE-N`.
  - Citations box: `PO-4419 Line 3`, `M-401 Rev 3 Grid C4`, and exact `RapidOCR` bounding boxes.
- Say: *"With one phone photo, SiteLens reads the nameplate, blurs any worker faces before inference, links serial U26K04812 to PO-4419 Line 3, and halts installation."*

### 1:45 – 2:40 | Live demo 2: gate delivery (`PO-4422`)
- Action: Click **Gate B slip PO-4422** (`Short -2`).
