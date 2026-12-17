## Context

A confirmation card (`.question-card`, `apps/desktop/src/styles/main.css` about line 3123) is a flex column capped at `max-height: calc(100vh - 200px)`. Two of its children may shrink: the body (`.question-card__body`, capped at `min(36vh, 480px)` and scrolling) and the options row (`.question-card__options`, scrolling). Both have `flex: 0 1 auto; min-height: 0` (about line 3140). In a 1000x600 window the card has a tab strip as well, so the content needs about 44px more than the cap. Flex shrinking takes that height from the options row, which falls to about 2px. The "Confirm" option is then clipped by its scrolling parent. Its bounding box is still inside the window, so `toBeVisible` and a box check pass, but nothing of it shows on screen.

## Goals / Non-Goals

Goals:

- The "Confirm" option, Send, Cancel and the message box of a confirmation card are visible at 1000x600, with or without tabs.
- A check that fails while they are covered.

Non-Goals:

- The lifecycle plugin, the dialog protocol, the two-pane layout and the window minimum size.
- Choice cards with many options. They keep their scrolling options row.

## Decisions

1. Add one rule: `.question-card[data-question-card="confirm"] > .question-card__options { flex-shrink: 0; }`. A confirmation has one option, so its row is short and never needs to shrink. The body then gives up the height and scrolls, as it already does for long content.
   - Rejected: `min-height: 44px` on every options row. It works, but it changes the spacing of choice cards.
   - Rejected: `flex: 1 1 0` on the body. It breaks the card layout.
2. `expectInsideWindow` in `apps/desktop/tests/core/long-dialogs.spec.ts` adds a hit test. It takes the element's bounding box and calls `document.elementFromPoint` at the box centre. The result must be the element itself or a descendant of it. All callers in that file get the stronger check.
3. One test covers the bug. It replaces "a very long tab keeps the tabs, buttons and message box on screen", whose case (a long markdown tab) it keeps as its Design tab. The Changes tab and the long Proposal tab are left out as their own cases: the same rule fixes them, and the spike showed it.

## Spike results

Spike at e807c5a9 in the real Electron app, from a scratch copy of the test suite. Files: `/tmp/task103-spike-shots/zz-task103-spike.spec.ts` and `zz-task103-probe.spec.ts`. Screenshots in `/tmp/task103-spike-shots/`.

- At 1000x600 the "Confirm" option is covered on: the folded Specs tab with 20 scenarios (just opened, and after "Expand all"), the folded Changes tab, and long Proposal and Design tabs. Covered means the box is inside the window but `elementFromPoint` at its centre returns another element. Compare `1000x600-2-folded-expanded.png` (broken) with `fix-1000x600-2-folded-expanded.png` (fixed).
- The tab strip, the message box, Send, Cancel and the composer stay visible in all cases. The "Two panes" layout passes, because its body has a fixed height.
- At 560x600 the folded cases fail too.
- With the rule from Decision 1 injected, all cases pass at 1000x600 and 560x600, including the hit test. A short confirmation, a choice with 80 options and a 1000px tall window look the same as before.
- The current long-tab test passes in the broken state, because its helper checks only `toBeVisible` and the bounding box.

## Review bar

The scenario check proves, in the real Electron app at 1000x600 with the folded layout: the tab strip, "Confirm", Send, Cancel and the message box are inside the window and are the topmost element at their centre point; the scenario list and the Design tab scroll inside the card; and the card still answers the question.

It leaves out, as accepted risk: the Changes tab, long Proposal tabs and windows narrower than 1000px (same rule, shown by the spike only); the look of the card beyond the hit test, such as spacing; the two-pane layout; and a partly cut option whose centre is still visible.

## Risks / Trade-offs

- A confirmation with a very long single option label would not shrink its row. Confirmations have one fixed "Confirm" option, so this does not happen.
