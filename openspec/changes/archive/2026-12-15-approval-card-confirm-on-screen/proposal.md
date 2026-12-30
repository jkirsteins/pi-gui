## Why

On 2026-12-06 the user could not click Confirm on a design approval card. The card listed 14 scenarios, and the Confirm option was hidden. The user had to decline twice and type a reply. A spike at e807c5a9 shows the bug still happens in a 1000x600 window, the smallest window the app allows. It happens on every confirmation card with tabs whose tab content is long: the folded Specs tab, the Changes tab, and long Proposal and Design tabs. The existing test for a long tab passes in this broken state, because it checks only the bounding box of Confirm, and not whether another element covers it.

## What Changes

- The answer row of a confirmation card (the "Confirm" option) no longer shrinks when the card runs out of height. The card body, which already scrolls, gives up the height instead.
- The test helper `expectInsideWindow` in `apps/desktop/tests/core/long-dialogs.spec.ts` also checks that the element is not covered: the element at its centre point must be the element or one of its children.
- The test "a very long tab keeps the tabs, buttons and message box on screen" becomes "a design approval card keeps Confirm, Send, Cancel and the message box on screen". It uses a realistic design approval card: tabs "Proposal", "Specs (20 scenarios)" with an outline, and a long "Design" tab.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `user-questions`: the scenario "A very long tab keeps the buttons on screen" of the requirement "A confirmation can show tabs" becomes a design approval card with an outlined Specs tab of 20 scenarios, and the controls must be visible, not only inside the window.

## Impact

- `apps/desktop/src/styles/main.css`: one rule for the options row of confirmation cards.
- `apps/desktop/tests/core/long-dialogs.spec.ts`: a stronger helper and one rewritten test.
- No change to the lifecycle plugin, the dialog protocol, the two-pane layout or the window minimum size.
