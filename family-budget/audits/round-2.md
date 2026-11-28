# Round 2 audit — 88 / 100

Same walkthrough as round 1, run after the round-1 fixes. Zero console errors or warnings
(round 1 had a duplicate-key warning and hydration risk).

| # | Goal | R1 | R2 | Notes |
|---|------|---:|---:|-------|
| 1 | Clarity | 8 | 9 | Comparison is now a compact pill. The caption after it still wraps on one word ("so / far"). |
| 2 | Deference | 8 | 9 | Ring % now in label colour; nothing competes with the content. |
| 3 | Depth & hierarchy | 8 | 9 | Unchanged structure; sheets and collapsing titles behave like iOS. |
| 4 | Platform consistency | 8 | 9 | Budget rows now read like Fitness rings (coloured icon inside the ring). |
| 5 | Intuition & speed | 8 | 9 | Category labels no longer clip, but "Transportation" now breaks mid-word. |
| 6 | Feedback & forgiveness | 8 | 8 | Approvals show "+$0.50" clearly. Still missing the most iOS-native gesture: **swipe a row to delete**. |
| 7 | Data visualisation | 7 | 9 | Hero ring and Budgets tab now agree (91% / 92% → same basis). Overflow lap no longer renders as a blob. "Last 12 months" wording correct. |
| 8 | Accessibility | 7 | 9 | Secondary text raised to ~5.0:1 on white (iOS default is ~3.6:1). No duplicate keys. |
| 9 | Kids experience | 8 | 9 | 2×2 picture pickers, buttons never wrap, approvals readable. |
| 10 | Responsiveness & polish | 6 | 9 | Welcome no longer overflows; Activity no longer fades on load; dates computed in the phone's time zone so server and phone always agree. |

**88 — below the 90 target**, so round 3 is required.

## Fixes for round 3
1. Swipe-to-delete on Activity rows (with Undo), like Mail and Wallet.
2. Comparison caption shortened to "$141 less than last month".
3. Category picker labels use Caption 2 so "Transportation" fits without breaking.
4. Server Action body limit raised to 4 MB so large CSV imports don't fail.
5. List separators kept correct inside swipeable rows.
