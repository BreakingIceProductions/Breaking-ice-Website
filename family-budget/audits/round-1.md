# Round 1 audit — 76 / 100

Fresh screenshots of every screen (iPhone 15 Pro light/dark, iPhone SE, 1280px desktop) and a scripted
walk-through: Face ID sign-up with a virtual authenticator → sign out → sign in, add/edit transaction,
search, budgets, kid mode, grown-up approvals, CSV import, camera viewfinder (fake camera), scan review
(mocked reader).

| # | Goal | Score | Why points were lost |
|---|------|------:|----------------------|
| 1 | Clarity | 8 | Hero comparison line wraps into 3 lines on small phones; Activity month header is dense ("$6,323.64 · +$13,960.00"). |
| 2 | Deference | 8 | Good translucent bars; ring % text in tint blue competes with the ring itself. |
| 3 | Depth & hierarchy | 8 | Sheets, large-title collapse and Cancel/Done placement are right. Settings has its own back button but no tab is selected. |
| 4 | Platform consistency | 8 | Native look overall. Budget rows put a filled glyph inside a same-colour ring — reads as a blob, not like Fitness. |
| 5 | Intuition & speed | 8 | Scan is 1 tap, add is 3 taps, search works on stores/tags/amounts. Category labels clip ("Kids & Childcar"). |
| 6 | Feedback & forgiveness | 8 | Toasts + Undo on delete. Approvals row truncates the amount ("wants to add $0.…"). |
| 7 | Data visualisation | 7 | **Bug:** hero ring says "104% of budget" while the same card says $7,636 left over — it compared *all* spending to a budget that only covers some categories. Second-lap overflow renders as a dark blob. "this year" label is wrong for a rolling 12 months. |
| 8 | Accessibility | 7 | Secondary text (iOS 60% grey) is ~3.6:1 on white — below our 4.5:1 goal. Duplicate React key warning on Budgets. |
| 9 | Kids experience | 8 | Jars, read-aloud, money pad, celebration and press-and-hold all work. "Where did it come from?" lays out 3 + 1; "I spent money" wraps. |
| 10 | Responsiveness & polish | 6 | **Bug:** Welcome/setup form overflows the screen width. **Bug:** Activity list renders faded (a phantom search on mount). **Bug:** server computes "today" in UTC — evenings in the US would show the wrong day/month and pay allowance early; dates could mismatch between server and phone. |

## Fixes for round 2
1. Welcome layout overflow.
2. Hero ring counts only budgeted categories (same as the Budgets tab); neutral % text; shorter comparison pill.
3. Fitness-style budget rows: category-coloured icon inside the ring.
4. Activity: no phantom search on mount; whole-dollar month header.
5. Time zone: phone sends its zone; server computes today/this month/allowance days in it.
6. Secondary label contrast raised to ≥ 4.5:1 (light mode).
7. Category picker labels wrap to two lines instead of clipping.
8. Approvals row: "Maya · +$0.50".
9. Kid money pickers in a 2×2 grid; kid buttons never wrap.
10. Duplicate key; "last 12 months" wording; hide the dev badge from screenshots.
