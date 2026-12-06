# Proposal

## Why

A question or prompt is useless if its buttons are off screen. The design approval card already caps its message and scrolls it, but nothing tests that, and a spike in a 1000x600 window showed two cases that still break: a choice with many options pushes its Dismiss button and the message box off screen, and a text prompt with a long title pushes its Submit button off screen.

## What Changes

- A choice card with many options scrolls its options inside the card; Dismiss and the message box stay on screen.
- A text prompt (input or editor) never grows taller than the window; its content scrolls and its Cancel and Submit buttons stay on screen.
- A new end-to-end test pins all three cases, including the long confirmation that already works, so they cannot regress.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `user-questions`: adds a requirement that every question card and text prompt keeps its buttons on screen however long its content is.

## Impact

- `apps/desktop/src/features/extensions/question-card.tsx` and `extension-session-ui.tsx`: layout of the choice options and of the modal.
- `apps/desktop/src/styles/main.css`: height caps and scroll regions for `.question-card` options and `.extension-dialog`.
- New test `apps/desktop/tests/core/long-dialogs.spec.ts`.
- No change to the plugin, the session driver or the dialog protocol.
