# Apple design parity audits

The goal: the app should feel like something Apple shipped, judged against how Apple's
Human Interface Guidelines prioritise design and intuition. Each audit round scores the
app against the ten goals below (10 points each, 100 total). The target is **≥ 90**.

Every round is done from fresh screenshots of every screen and state, on an iPhone 15 Pro
(light and dark) and on a desktop/iPad width, plus a scripted walk through the real flows
(Face ID sign-up with a virtual authenticator, adding, editing, deleting and undoing a
transaction, budgets, kid mode, grown-up approvals, CSV import).

## The ten goals

| # | Goal | What "10" looks like (Apple's bar) |
|---|------|-------------------------------------|
| 1 | **Clarity** | One obvious focus per screen. SF type ramp (Large Title → Footnote) used consistently; numbers are tabular; nothing truncates awkwardly. |
| 2 | **Deference** | Content first. Chrome is translucent and recedes (blurred bars), no decorative noise, colour is used for meaning. |
| 3 | **Depth & hierarchy** | Clear navigation model: tab bar → screen → sheet. Large titles collapse into the nav bar. Sheets slide up, can be dragged down, and have Cancel/Done in the right places. |
| 4 | **Platform consistency** | Looks native: inset grouped lists, system colours, Settings-style glyph tiles, segmented controls, switches, chips. Light & dark both correct. Safe areas respected. Home Screen app (manifest, icon, standalone). |
| 5 | **Intuition & speed** | Core jobs need almost no thought: scan ≤ 2 taps from launch, add an expense ≤ 3 taps, find anything by typing. Sensible defaults (today, me, learned category). Empty states teach the next step. |
| 6 | **Feedback & forgiveness** | Every action acknowledges itself (toast, animation, haptic where possible). Destructive actions are confirmed or undoable. Errors are human and say what to do. |
| 7 | **Data visualisation** | Several distinct, honest views of the money (rings, pace, donut, bars, net, calendar, weekday, people, places). Legends/labels so colour is never the only cue, a hover/tap readout on every chart, one axis per chart, consistent colours per category. |
| 8 | **Accessibility** | Contrast ≥ 4.5:1 for text, 44 pt targets, labels on icon buttons, live regions for changing values, reduced motion honoured, text scales with rem. |
| 9 | **Kids experience** | Usable by a child under 8: pictures over words, huge targets, read-aloud, celebration, nothing a child can break (grown-up actions need press-and-hold + approval). |
| 10 | **Responsiveness & polish** | Works iPhone SE → iPad → Mac (sidebar), no layout bugs, no hydration errors, no console errors, smooth transitions. |

Round reports: `round-1.md`, `round-2.md`, `round-3.md`.
