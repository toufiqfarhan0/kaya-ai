# Project Horizon Synthetic Dataset — Sources & Methodology

All project records in `data/project_horizon/` represent a **synthetic 12MW Tier-III Data Center build (`PROJ-HORIZON-DC1`, Navi Mumbai)** constructed specifically for reproducible evaluation of **SiteLens** (Track 02: Contextual Intelligence). **Zero confidential client, contractor, or real worker data is used.**

## Public Reference Standards & OEM Product Lines Cited
1. **CSI MasterFormat (Construction Specifications Institute):**
   - `23 64 26` — Rotary-Screw / Scroll Water Chillers
   - `26 24 13` — Switchboards (480Y/277V, 3-Phase)
   - `26 24 16` — Panelboards (`LP-2A`, `LP-2B`)
   - `26 32 13` — Packaged Engine Generators (Diesel Standby)
2. **Public OEM Product Families Referenced:**
   - **Trane CGAM-120** Air-Cooled Scroll Chiller (120-ton nominal class, 460V/3Ph/60Hz or 415V/50Hz export configuration)
   - **Schneider Electric Square D QED-2** Switchboard & **NQ** Lighting/Appliance Panelboards
   - **Caterpillar C32** 1000 kW Diesel Generator Set
3. **Privacy & Synthetic Media Generation:**
   - Site equipment nameplate images, gate packing slips, and floorplan SVGs are generated programmatically from `backend/app/db/generate_fixtures.py` using Pillow (`PIL`) and vector SVG.
   - Site-walk audio fixtures (`sitewalk_memo.wav`) are synthesized programmatically with zero real human voiceprints or personal names; any test names passed to the API are scrubbed by `PrivacySanitizer` into synthetic role IDs (`SUPT-01`, `DRIVER-07`).
