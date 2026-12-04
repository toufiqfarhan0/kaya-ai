# SiteLens Visual Specification (`style.md`)

## Reference Directions (Space, Type & Contrast)

1. **Fonts In Use — Swiss Technical Specimen**
   - Space: Generous asymmetrical margins with tight `8px` internal line grouping and wide `48px–72px` section separations anchored by crisp vertical alignment edges.
   - Type: One single typeface (`IBM Plex Sans`) across display titles (`56–72px`, `-0.035em`), prose (`15px`), and tables (`13px`), relying on `tabular-nums` and extreme size jumps rather than font switching.
   - Contrast: Deep carbon ink (`#141413`) on warm museum paper (`#FAF9F5`) with a sharp muted stone tier (`#6B6A65`) and zero decorative shadows or colored washes.

2. **Are.na — Archival Research Ledger**
   - Space: Structured strictly around continuous `1px` hairline rules (`#DFDED8`) and asymmetric two-column indexes (`30%` label rail / `70%` content stack) instead of boxed tiles.
   - Type: Sentence-case specimen labels (`13px`) aligned to exact shared left edges; tabular lists separate identifiers and metadata by clean column alignment rather than bullet icons or pill clouds.
   - Contrast: Near-monochrome white/stone surface stepping (`#FFFFFF` instrument surface sitting inside `#FAF9F5` canvas) distinguished by thin `1px` borders instead of elevation shadows.

3. **Siteinspire — Architectural Engineering Instrument**
   - Space: Sharp `2px` architectural corner radius (`rounded-[2px]`) across all interactive controls, inputs, frames, and tables; dense functional utility zones never spill outside crisp outer containers.
   - Type: Strong headline weight (`500`/`600`) paired with `400` readable prose capped around `62ch`, keeping error and verification copy direct and unadorned.
   - Contrast: Strictly **one chromatic accent**—Signal Vermilion (`#C8321E`)—reserved exclusively for high-priority field holds (`HOLD_INSTALL`, `WRONG_LOCATION_CRITICAL`, `-2` short variance), active selection markers, and focused inputs.

---

## Non-Negotiable Banned List

- **One typeface only:** `IBM Plex Sans` (`var(--font-sans)`) everywhere. `font-mono` / `IBM Plex Mono` overrides are banned; numeric alignment uses `font-variant-numeric: tabular-nums`.
- **One accent only:** Signal Vermilion (`#C8321E`) is the sole chromatic color in UI chrome and states. Secondary rainbow colors (green, amber, blue, purple) in UI buttons, pills, or banners are banned.
- **No card grids:** Repeating multi-column card grids (`grid-cols-2` / `grid-cols-3` of boxed tiles for features, workflow steps, or specs) are banned. Use horizontal hairline-divided rows and editorial asymmetric specification columns instead.
- **No hero with two buttons:** The hero contains strictly **one** primary action button.
- **Zero default shadcn chrome:** No `rounded-md`/`rounded-xl`/`rounded-full` default pill clutter, no `shadow-sm`/`shadow-lg`, no tracked-out ALL-CAPS eyebrows, no emojis, and no `border-radius` blobs.

---

## Design Tokens (Replace All Library Defaults Before Placing Components)

- `--canvas`: `#FAF9F5` (warm architectural paper)
- `--surface`: `#FFFFFF` (instrument surface)
- `--recessed`: `#F2F1EB` (subtle inset tint on hover/table head/code well)
- `--hairline`: `#DFDED8` (1px structural rule)
- `--hairline-strong`: `#B8B6AE` (input border & focused dividers)
- `--ink`: `#141413` (primary carbon ink)
- `--ink-secondary`: `#474641` (body prose ink)
- `--ink-mute`: `#75736C` (metadata & captions)
- `--accent`: `#C8321E` (Signal Vermilion — sole chromatic accent)
- `--accent-hover`: `#A42615`
- `--accent-tint`: `#FDF2F0`
- `--radius`: `2px` (sharp architectural corner everywhere; `0px` on divider rows)
- `--shadow`: `none`

---

## Layout Specification (Written Before Code)

1. **Masthead (`nav.tsx`):** Full-width `56px` horizontal bar bounded by a bottom `1px` `--hairline`. Left: `24x24` solid `--ink` square mark `"SL"` paired with lowercase `"sitelens"`. Right: horizontal link group (`Workbench`, `Specification`, `Architecture`, `FAQ`) plus indexed PO count (`8 PO lines`) separated visually by crisp spacing—no pill borders.
2. **Hero:** Two-column asymmetric editorial split (`max-w-[1160px]`, `12-column` grid). Left (`7 cols`): stacked display title (`"Your site. / Your drawings."` in `--ink`, `"Never guess."` in `--ink-mute`). Right (`5 cols`): 3-line operational summary and **strictly ONE primary button** (`"Open live workbench"`) in crisp `2px`-radius `--ink` fill (`hover:--accent`), anchored at the bottom baseline by a single hairline caption.
3. **Interactive Verification Instrument (`#workbench`):** Full-width `1px`-bordered `#FFFFFF` architectural sheet split by a central vertical `1px` hairline rule on desktop (`>= lg`) and stacked cleanly at `390px` mobile.
   - *Left Rail (`4 cols` + `border-r`):* `"Field scenarios"` index rows (active row marked by a `2px` left Signal Vermilion rule + underlined row tint) above a hairline-divided 4-tab capture bar (`Scan`, `Slip`, `Walk`, `Locate`) with square-crisp `#FAF9F5` inputs and dropzones.
   - *Right Ledger (`8 cols`):*
     - Top verdict ledger strip (`WRONG_LOCATION_CRITICAL` underlined and tagged in Signal Vermilion `--accent`, or `VERIFIED_MATCH` in solid `--ink` with checkmark; right-aligned `Confidence 96% · LOCAL` tabular numerals).
     - Side-by-side spatial blueprint comparison frames (`Observed M-301` vs `Specified M-401`) with crisp `2px` overlay pins (no blurred shadows).
     - Packing slip reconciliation rows (`table` separated solely by `1px` rules; `-2` short highlighted cleanly in vermilion ink).
     - Site-walk timestamped ledger and human confirmation rows (`LP-2A` vs `LP-2B`).
     - Citations & recommended actions split by an internal vertical hairline (`HOLD_INSTALL` tagged cleanly in `--accent`, `CLEAR_FOR_INSTALLATION` in pure `--ink`).
     - Bottom inspector bar opening our re-skinned native **`Dialog`** containing raw `SiteLensResponse` JSON & SHA-256 `evidence_hash`.
4. **Specification & Architecture (`#specification`, `#architecture`, `#faq` — Zero Card Grids):**
   - `#specification`: Asymmetric editorial index (`30%` left sticky section title / `70%` right vertical list of 3 numbered specification rows divided by `1px` horizontal rules, each with an inline `"Load scenario"` text trigger).
   - `#architecture`: Pure hairline specification ledger table listing deterministic rules (`Confidence 0.78`, `Multi-unit tie`, `Offline RapidOCR vs Hybrid Gemini`, `PrivacySanitizer`, `5 Amber MCP Tools`).
   - `#faq`: Crisp full-width `1px`-rule-divided FAQ accordion rows.
5. **Footer:** Single hairline top border with wordmark attribution left and anchor jump links right.
