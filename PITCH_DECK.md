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
- One field web app (`http://127.0.0.1:3000/?demo=1`) paired with a 6-tool MCP server (`stdio` and HTTP) for Amber:
  1. Spatial equipment check (`verify_site_equipment`): photo compared to drawing pins (`WRONG_LOCATION_CRITICAL`).
  2. Gate delivery reconciler (`reconcile_gate_delivery`): packing slip diff catching `-2 SHORT` before BOL sign-off.
  3. Voice site-walk ledger (`process_site_walk_audio`): `[mm:ss]` schedule updates paired with ambiguity flags.
  4. Warehouse locator (`locate_material`): staging rack (`WH-RACK-B04`) plus target install zone sheets.
