# Design

## Context

Questions (confirm, select) are drawn by `QuestionCard` in the composer footer; text prompts (input, editor) by `ExtensionDialog` as a centered modal. `.question-card__body` is already capped at `min(38vh, 360px)` and scrolls, so long confirmations work. Choice options are rendered inside `.question-card__actions`, a wrapping flex row with no height cap, next to Dismiss. `.extension-dialog` has no height cap and no scroll region.

A spike (throwaway copy of `jk`, Electron window resized to 1000x600) measured the bottom button of each case: long confirmation -> Confirm at y=416 (inside); 80 options -> Dismiss at y=1846 (outside, message box also pushed off); input with a 5600-character title -> Submit at y=2694 (outside); editor with 500 lines and a short title -> Submit at y=398 (inside, the textarea scrolls); an editor with a long title overflows the same way as the input, since both share the modal.

## Goals / Non-Goals

Goals: answer buttons and, for cards, the message box stay inside the window for any content length.

Non-goals: changing how many options an agent may offer, restyling the cards, or changing the dialog protocol.

## Decisions

- **Options get their own scroll region.** Move the select options out of the actions row into a separate list element with the same height cap pattern as the body (`max-height` in `vh` with a pixel ceiling, `overflow-y: auto`). Dismiss and the reply hint stay in the actions row below it. Alternative considered: capping the whole card and scrolling it; rejected because Dismiss would scroll away with the options.
- **The modal is capped to the window and scrolls its content.** `.extension-dialog` gets `max-height` relative to the window below the title bar and becomes a column whose content (title, body, options, input) scrolls while the actions row stays pinned. This follows the existing `.custom-endpoint-dialog` pattern in `main.css`. Alternative considered: truncating long titles; rejected because the user would lose text they may need to read.
- **One test file drives the window to 1000x600** with `BrowserWindow.setSize`, as `sidebar-toggle.spec.ts` does, injects each request with `emitTestSessionEvent` as `question-cards.spec.ts` does, and asserts bounding boxes against `window.innerHeight`.

## Risks / Trade-offs

- [Moving options out of the actions row changes the existing card layout] -> rerun `question-cards.spec.ts` and `question-dialogs.spec.ts`; keep the `data-testid` and `data-question-card` attributes and option button roles unchanged.
- [Very short windows (below about 400px) may still crowd the card and the composer] -> out of scope; 600px is the smallest window the app is tested at for this change.
