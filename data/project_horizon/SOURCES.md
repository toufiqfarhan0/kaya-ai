# SiteLens Synthetic Datasets — Sources & Provenance

All sample records, media fixtures, and 3D/PDF assets bundled in this repository are **100% synthetic** and constructed specifically for reproducible evaluation of **SiteLens** (Kaya AI Grand Challenge Edition 2 — Track 02: Contextual Intelligence). **Zero confidential client, contractor, or real worker data is used.**

---

## 1. Four Seeded Multi-Sector Jobsites (`backend/app/db/seed.py`)

| Project ID | Name & Focus | Location | Key Equipment / Orders |
| --- | --- | --- | --- |
| `PROJ-HORIZON-DC1` | Project Horizon — 12MW Tier-III Data Center | San Jose / Navi Mumbai Synthetic Reference (`project.json`) | `CH-4B` (`Trane CGAM-120`), `GEN-01` (`Cat C32`), `SWB-M1` (`Square D QED-2`), `LP-2A`/`LP-2B`, `PO-4419`–`PO-4422` |
| `PROJ-MERIDIAN-T2` | Meridian Aero — Terminal 2 Concourse | Bengaluru, IN | `AHU-04` (`Carrier 39HQ-108`), `UPS-01` (`Vertiv Liebert EXL 800kVA`), `PUMP-C1` (`Grundfos CR95-4`), `MER-GATE-B` |
| `PROJ-AURORA-FAB` | Aurora Semi — Cleanroom Fab 1 | Dholera, IN | `TX-SUB-01` (`ABB Resibloc 2500kVA`), `SCRB-02` (`Edwards Zenith Wet Scrubber`), `N2-GEN-01` (`Atlas Copco NGP 400+`) |
| `PROJ-SAHYADRI-MED` | Sahyadri Medical — ICU Wing B | Pune, IN | `ATS-ICU-01` (`ASCO Series 7000 400A`), `MED-GEN-02` (`Cummins C1500 D5`) |

---

## 2. Public Reference Standards & OEM Product Lines Cited
1. **CSI MasterFormat (Construction Specifications Institute):**
   - `23 64 26` — Rotary-Screw / Scroll Water Chillers
   - `23 73 13` — Modular Central-Station Air-Handling Units
   - `26 24 13` — Switchboards (480Y/277V, 3-Phase)
   - `26 24 16` — Panelboards (`LP-2A`, `LP-2B`)
   - `26 32 13` / `26 36 00` — Packaged Engine Generators & Transfer Switches
2. **Public OEM Product Families Referenced:**
   - **Trane CGAM-120** Air-Cooled Scroll Chiller
   - **Schneider Electric Square D QED-2** Switchboard & **NQ** Panelboards
   - **Caterpillar C32** & **Cummins C1500 D5** Diesel Generator Sets
   - **Carrier 39HQ-108**, **Vertiv Liebert EXL 800kVA**, **Grundfos CR95-4**, **ABB Resibloc 2500kVA**, **Edwards Zenith**, **Atlas Copco NGP 400+**, **ASCO Series 7000**

---

## 3. Offline Open-Source Models, Synthetic Fixtures & Visual Assets
- **Fixtures (`backend/app/db/generate_fixtures.py`):** Equipment nameplate PNGs (`ch4b_room302.png`, `gen01_verified.png`, `glare_unreadable.png`, `pmp999_unknown.png`), packing slip (`po4422_slip_short.png`), floorplan CAD plates (`M-301.svg`, `M-401.svg`, `E-201.svg`, `YARD-01.svg`), and unseen rotated/low-contrast/confusable stress fixtures are generated programmatically via Pillow and vector SVG.
- **Audio & Speaker Diarization (`audio_extractor.py`):** Seeded `sitewalk_memo.wav` uses synthesized speech waveforms with zero real worker voiceprints. Live uploads run locally through **`faster-whisper` (`tiny.en` `int8`)** with word timestamps and pure-`numpy` spectral speaker clustering (`SUPT-01`, `ELEC-LEAD-02`, `MECH-LEAD-01`).
- **Privacy Firewall (`sanitizer.py`):** Combines OpenCV Zoo **`YuNet`** (`face_detection_yunet_2023mar.onnx` in `backend/app/privacy/models/`) + Haar frontal/profile cascades, stripped PNG re-encoding, and offline **`spaCy` (`en_core_web_sm`)** + regex scrubbing to synthetic role tokens (`SUPT-01`, `ELEC-LEAD-02`, `DRIVER-07`, `DRIVER-ANON`, `PM-01`).
- **PDF & BIM Engines (`pdf_extractor.py`, `bim_ifc.py`, `SiteBimViewer.tsx`):** Submittals and PDF gate slips extract offline using **`IBM docling-parse`** + **`pypdfium2`** + **`RapidOCR`**. Every indexed project dynamically builds a real **`IFC4` BIM** STEP file via **`IfcOpenShell`** (`GET /api/v1/project/{id}/bim.ifc`) rendered in-browser via **`web-ifc` WASM** (`web/public/wasm/`) + **Three.js**.
- **Reference Architectural Plates (`web/public/images/*.jpg`):** Synthesized construction scene illustrations depicting the Level 4 mechanical bay, Gate B receiving courtyard, Level 2 electrical panel room, and North Generator Yard Pad (`zero` real worker photos).
