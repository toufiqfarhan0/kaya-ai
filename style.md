# SiteLens Architectural Monograph Style Specification (`style.md`)

> Single source of visual truth for re-skinning standard structural UI primitives (`button`, `input`, `card`, `nav`, `dialog`) into an authentic architectural CAD verification instrument. Replace every default token before rendering any component.

---

## 1. Visual References (Look & Craft Only)

### Reference A — `fontsinuse.com` · *Swiss Mechanical & Haas Technical Specimen*
1. **Space**: Full-width continuous ledger sheets bounded by `1px` edge-to-edge ink rules; zero floating box margins around sections.
2. **Type**: Single rigid grotesk typeface across oversized display headlines, uppercase index labels, and tabular numeric columns; hierarchy via scale ratio and weight alone.
3. **Contrast**: Warm archival rag paper (`#F4F3EF`) printed with pure carbon ink (`#111111`), struck selectively by safety vermilion (`#B8330A`).
4. **Dividers**: Column splits marked by thin vertical `1px` drafting hairlines (`#D2CFC5`), never filled grey containers.
5. **Geometry**: Hard `0px` square sheet corners everywhere; zero corner rounding or pill tags.

### Reference B — `are.na` · *Monograph Archive & Technical Index*
1. **Space**: Deliberate breathing room above section headings shifting into razor-tight, flush-aligned index rows below.
2. **Type**: Strict weight modulation (`700` headlines, `600` index tags, `500` active states, `400` body) with `tabular-nums` alignment on every figure.
3. **Contrast**: Flat tonal paper stepping (`#F4F3EF` sheet -> `#FFFFFF` active instrument -> `#ECEAE3` inset field -> `#111111` ink) without drop shadows.
4. **Rules**: Uniform `1px` solid stone hairlines (`#D2CFC5`); active states flip borders directly to solid carbon `#111111` or `#B8330A`.
5. **Markers**: Square typographic brackets and solid vs outlined rectangular tags instead of soft colored lozenges.

### Reference C — `siteinspire.com` · *Brutalist Engineering Spec & Telemetry Plate*
1. **Space**: High-contrast obsidian plate (`#111111`) opening band terminating in a dead-flat horizontal rule before the live instrument deck.
2. **Type**: Tightly tracked display headline (`-0.03em`) anchored to a **single** primary action — zero competing dual CTA clusters.
3. **Contrast**: >= 12:1 black-on-paper body reading contrast; >= 5.1:1 vermilion highlights on paper and white-on-vermilion holds.
4. **Sequence**: Editorial bands (Workflows, Guarantees, FAQ) unfold as numbered horizontal ledger rows (`01 / 02 / 03`), never card grids.
5. **Chrome**: Zero backdrop blur, zero radial aura blobs, zero drop-shadow elevation, zero traffic-light color proliferation.

---

## 2. Token Replacement Table

Every Tailwind / shadcn default (`Inter`, `slate-*`, `rounded-md`, `shadow-sm`, multi-accent states) is banned and replaced strictly by:

| Category | Token / CSS Variable | Value | Role |
| :--- | :--- | :--- | :--- |
| **Typeface (Single)** | `--font-plex` (sans/display/mono unified) | `IBM Plex Sans` (`400, 500, 600, 700`) | All copy, headings, codes, metrics (`tabular-nums` enforced) |
| **Canvas (Rag Paper)** | `--sl-canvas` | `#F4F3EF` (`244 243 239`) | Page sheet background |
| **Surface (Pure Sheet)** | `--sl-surface` | `#FFFFFF` (`255 255 255`) | Active instrument surface & modal sheet |
| **Recessed Well** | `--sl-recessed` | `#ECEAE3` (`236 234 227`) | Inputs, table heads, inset schematic plate |
| **Command Plate (Dark)** | `--sl-cmd` / `--sl-cmd-surface` | `#111111` / `#181817` | Opening hero plate & terminal JSON blocks |
| **Primary Ink** | `--sl-ink` | `#111111` (`17 17 17`) | Headings, active controls, primary figures |
| **Secondary Ink** | `--sl-secondary` | `#383733` (`56 55 51`) | Body prose & descriptions (`>10:1` on light) |
| **Muted Ink** | `--sl-mute` | `#595750` (`89 87 80`) | Metadata, hints, captions (`>=6.3:1` on paper) |
| **Hairline Rules** | `--sl-hairline` / `--sl-hairline-strong` | `#D2CFC5` / `#9E9B90` | Strict `1px` orthogonal borders & row dividers |
| **Single Chromatic Accent** | `--sl-brand` (`--sl-accent` / `--sl-warn`) | `#B8330A` (`184 51 10`) | Holds, wrong-floor deviations, primary CTAs, focus rings (`5.6:1` white-on-accent) |
| **Accent Hover / Tint** | `--sl-brand-hover` / `--sl-brand-tint` | `#8F2606` / `#FCF1ED` | Pressed fill / subtle critical alert wash |
| **Cleared / Nominal** | `--sl-ok` / `--sl-ok-tint` | `#111111` / `#ECEAE3` | Strict monochrome pass state (square solid ink marker, zero green) |
| **Border Radius** | `--sl-radius` | `0px` (`rounded-none`) | Hard drafting-sheet corners globally |
| **Box Shadow** | `shadow-*` | `none` | Flat surface & `1px` rule hierarchy only |
| **Spacing Grid** | `4px` base scale | `16px / 24px / 48px / 72px` | Cells `16px`, containers `24px`, bands `48px–72px` |

---

## 3. Hard Banned List

1. **NO second typeface**: No monospace/serif/second grotesk split (`JetBrains Mono`, `Inter`, `Public Sans` removed). Numerical figures and codes use `IBM Plex Sans` + `font-variant-numeric: tabular-nums` uppercase tracking.
2. **NO second chromatic accent**: Green (`#047857`), amber (`#b45309`), crimson (`#b91c1c`), blue, slate-blue tints are banned. Everything is carbon/stone/paper monochrome plus `#B8330A` Safety Vermilion.
3. **NO card grids**: Zero 2/3/4-column boxed card arrays (`grid-cols-3 gap-4 rounded-lg border`). Structured sections use horizontal ruled ledger rows (`border-t divide-y`) or tight edge-to-edge split columns (`divide-x`).
4. **NO hero with two buttons**: The hero carries strictly **one** primary action (`Open live workbench ->`), with secondary cockpit access living only in the top header bar.
5. **NO rounded pills or drop shadows**: Zero `rounded-full`, `rounded-lg`, `rounded-md`, `shadow-sm`, `shadow-lg`, `shadow-2xl`, `backdrop-blur`, or radial gradient glows.

---

## 4. Layout Specification (Written Before Code)

1. **Navigation Chrome (`ui/nav.tsx`)**: Flat `#111111` strip (`56px` min-height) bounded underneath by `1px solid #2E2E2B`. Left zone carries square `SL` carbon/vermilion monogram + `SiteLens`; center holds crisp `1px`-spaced text links (`Workbench`, `Workflows`, `Guarantees`, `FAQ`, `Field cockpit ->`); right holds plain tabular counter (`8 PO lines · 2 open`) without any rounded-pill wrapper.
2. **Opening Broadsheet Hero (`page.tsx`)**: Flat `#111111` plate separated into a crisp `12`-column horizontal asymmetric split by space — left `6` columns stack display title (`Your site. / Your drawings. / Never guess.`), one crisp 2-sentence operational spec (`max-w-[46ch]`), and **one** sharp `#B8330A` vermilion CTA (`Run live verification`). Right `6` columns mount the orthographic `SpatialTraceSchematic` frame on `#181817` (`1px solid #2E2E2B`, `0px` corners), followed directly by an unboxed hairline `dl` ledger showing `Observed on site` (`M-301 · B3`), `Specified on drawing` (`M-401 · C4`), `Rework blocked` (`$50K+`), and `Auto-hold gate` (`< 0.78`). No pill tags, no glow blobs, no shadow.
3. **Live Inspection Workbench Deck (`#workbench`, `SiteLensWorkbench.tsx`)**: Bounded immediately beneath a hard `1px` edge-to-edge rule (`bg-sl-surface border border-sl-ink` with `0px` corners). Top control strip pairs native square project selector + inline flat tabular metrics (`8 POs`, `2 OPEN`, `HYBRID MODE`) + square hairline `Registry` & `#B8330A` `Import project` actions. Underneath lies a continuous `6`-column horizontal preset bar (`divide-x` flush buttons, no card gaps — clicking triggers scenario execution). Below that, a `12`-column split separated by a vertical `1px` rule puts `FieldCapture` + `Verification Envelope` on the left (`col-span-4`) and Verdict Banner (`CRITICAL HOLD` in `#B8330A` vermilion or `VERIFIED` in crisp carbon `#111111`), straight architectural meter (`0px` square progress bar), and dual `FloorplanOverlay` CAD plates (`Observed on Site` vs `Specified on Drawing` rendered inside crisp `1px` drafting frames) / `DeliveryDiffTable` / `SiteWalkLedger` on the right (`col-span-8`). Below the split sits a full-width two-column `divide-x` block (`Authoritative Sources Cited` and `Recommended Field Actions`) and expandable black-plate `McpInspectorDrawer`.
4. **Ruled Editorial Ledger Sections (`#workflows`, `#guarantees`, `#faq`)**: Zero boxed card grids.
   * **`01 / Field Workflows`**: Three continuous horizontal `1px`-divided numbered rows (`01`, `02`, `03`) spanning full width: `[No. + Tool Key]` | `[Workflow Title + Spec Copy]` | `[Flat Trigger Link ->]`. Clicking a trigger loads the scenario into the workbench above.
   * **`02 / Verification Architecture & Thresholds`**: Interactive horizontal 4-step pipeline strip separated by vertical `1px` hairlines (`Stage 01 -> 04`, clicking reveals the full-width black invariant bar beneath) paired with a crisp open-border technical specification table (`Constraint | Threshold / Rule | Behavior`).
   * **`03 / Engineering Guarantees (FAQ)`**: Single-column ruled accordion (`border-t border-b divide-y`) directly adjacent to left-column sticky index title (`max-w-[54ch]` answer copy, sharp square `+ / -` state indicator).
5. **Full-Width Carbon Footer**: `#111111` footer band matching nav ink rules (`SiteLens · FastAPI + MCP` | live endpoint status & nav links).
