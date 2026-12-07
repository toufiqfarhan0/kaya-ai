# SiteLens — 9-Slide Pitch Deck

> **Track:** Track 02 · Contextual Intelligence (`Built for Kaya Amber`)  
> **Division:** `[Student / Professional]` *(fill before Devpost submission)*  
> **Team:** `[Member 1 — College/Company]`, `[Member 2 — College/Company]` *(fill before Devpost submission)*  
> **Live Deck & PDF:** `http://127.0.0.1:3000/pitch` · `http://127.0.0.1:3000/sitelens-pitch-deck.pdf`

---

## Slide 1 · 01 · On the Jobsite Today

**"Amber tracks every PO. I'm on the crane deck."**

- **The reality:** Same 120-ton chiller skid, bolted onto the wrong floor because paper drawings sit in a trailer and short trucks roll out before anyone checks.
- **Field anchor:** `CH-4B · Level 4 Penthouse` — **`$50K+` saved** per prevented wrong-floor rig.
- **Visual:** Mechanical penthouse chiller installation bay (`/images/chiller-bay-warm.jpg`) + CTA to `/workbench`.

---

## Slide 2 · 02 · Two Places Schedules Bleed

**Same chaos at the crane deck and at Receiving Gate B.**

- **Under the crane (`CH-4B · Room 302`) — "The chiller is slung."**  
  Nobody cross-checks six PDF drawings until bolts are torqued on the wrong floor. Re-craning and re-piping wastes weeks and `$50,000+`.
- **At Gate B & walkdowns (`PO-4422 · Walk Memo`) — "Truck leaves in 5 minutes."**  
  Clerks sign short packing slips while two lug kits are missing, and superintendents voice-note 2-day delays — so Amber never knows in time.
- **Real-world last-mile blind spot:** Office tools know what was ordered. Field crews make physical handoffs under glare, noise, and tight schedules without live ground truth (`/images/gate-receiving-daylight.jpg`).

---

## Slide 3 · 03 · Why Generic AI Fails on Site

**Every major jobsite hits the same blind spot — and generic chatbots guess.**

- When glare smears a serial plate, standard VLMs invent a confident answer (*"Looks like Trane CH-3A, install in Room 302"*).
- On steel and concrete, one fabricated confidence score creates real rework.

---

## Slide 4 · 04 · Brand Reveal (`SiteLens`)

**That's why we built `SiteLens` — Amber's physical eyes on the jobsite.**

- Verifies photos, gate slips, walkdown memos, and CAD/BIM zones strictly against your active site's SQLite truth.
- Refuses to guess: halts automatically whenever confidence drops below **`0.78`**.

---

## Slide 5 · 05 · Zero-Friction Brief

**Give this on a phone. Get grounded proof.**

| Give This (Phone / Field Input) | → | Get Grounded Proof (`Verified Verdict · $0.00 Offline`) |
| :--- | :---: | :--- |
| • Nameplate Photo or QR | | **Exact PO Match or Safe Stop** |
| • Gate Packing Slip (Photo / PDF) | → | • Exact PO & line · 2D CAD sheet + 3D BIM pin |
| • Walkdown Memo (`.wav` / `.mp3`) | | • Who / When / Next steps |
| • Submittals & Drawings (`.pdf` / `.ifc`) | | • One-click NCR & OS&D shortage report · SHA-256 audit hash |

---

## Slide 6 · 06 · How It Works End-to-End

**One field clue. Seven grounded steps.**

1. **`01` Field Phone:** Crew snaps plate, slip, or records memo.
2. **`02` Privacy Shield:** YuNet blurs faces, strips EXIF, scrubs PII.
3. **`03` Offline Readers:** RapidOCR glare fix, docling PDF, Whisper.
4. **`04` SQLite Truth:** Cross-check serial, specs, qty & PO line.
5. **`05` 3D + 2D Twin:** Pin observed zone vs CAD & IFC4 BIM.
6. **`06` Stop Gate:** `< 0.78` confidence or tie halts for human.
7. **`07` Amber + Crew:** Verified PO state, Who/When, NCR/OS&D.

---

## Slide 7 · 07 · Every Live Tool Amber Calls (`:8001` / `stdio`)

**7 MCP tools · Shared SQLite truth**

1. **`verify_site_equipment`** — Checks nameplate serial, voltage & room against open POs, CAD sheets & IFC4 BIM.
2. **`reconcile_gate_delivery`** — Reads delivery slip photos/PDFs, catches short shipments & drafts OS&D claims.
3. **`process_site_walk_audio`** — Diarizes speakers offline, masks personal names to role badges & logs schedule slips.
4. **`locate_material`** — Finds laydown bay or yard pad plus 3D cross-floor transfer path & 2D CAD sheets.
5. **`get_zone_context`** — Surfaces co-located equipment in the same bay, pending trucks & critical-path float.
6. **`resolve_human_handoff`** — Applies Confirm / Reject atomically with `BEGIN IMMEDIATE` & idempotency keys.
7. **`list_projects`** — Switches live between Horizon Data Center and newly onboarded `.pdf`/`.ifc` jobsites.

---

## Slide 8 · 08 · Safety Stop Gate & Field Proof

**Confidence `< 0.78` stops the rigging.**

- **Verified benchmarks:** **`0.0%` False Positives** · **`62+17` Verified Specs** (`62` pytest + `17` Vitest)
- **4-Step Stop Gate Flow:**
  1. **`01` Blurry Scan or Tie:** Sun glare smears a serial label, or two yard racks match PO lines.
  2. **`02` `< 0.78` Stop Gate:** SiteLens refuses to hallucinate a match and freezes the action.
  3. **`03` Human Decision:** Crew gets Who / When steps and taps Confirm, Reject, or Retake.
  4. **`04` Atomic Proof:** PO state & SHA-256 audit hash update cleanly once — never double-posted.
- **Field Evidence:**
  - `SHEET M-401 · LEVEL 4 PENTHOUSE TARGET BAY` — `CH-4B` hold prevented (`/images/chiller-bay-warm.jpg`)
  - `GATE B RECEIVING · PO-4422` — shortage caught before truck departure (`/images/gate-receiving-daylight.jpg`)

---

## Slide 9 · 09 · Built for Kaya Amber & Live Jobsites

> *"Don't guess under the crane. Let SiteLens verify it for Amber."*

- **Deploy in 15 seconds:** Run live checks in 3D & 2D CAD, upload submittal PDFs and IFC4 BIM models, or onboard your own construction site in 15 seconds at `$0.00` offline.
- **Accuracy:** `0.0%` false positives on unseen stress tests.
- **Field ROI:** Stops `$50K+` crane rework & short BOLs.
- **Privacy:** Blurs faces locally & scrubs PII to role IDs.

---

### Devpost Submission Placeholders
- **Track:** Track 02 · Contextual Intelligence
- **Division:** `[Student / Professional]`
- **Team:** `[Member 1 — College/Company]`, `[Member 2 — College/Company]`
- **Repo & Live Routes:** `[Insert GitHub Repo URL]` · `/workbench` · `/docs` · `/pitch`
