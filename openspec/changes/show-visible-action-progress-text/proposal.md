## Why
A slow desktop action shows a small spinner after 150 ms. Its progress text ("Archiving...", "Pinning...", "Renaming...") is only the spinner's accessible name and hover tooltip. Nothing readable is visible without hovering. TASK-204 asks that long work shows visible progress text. This is backlog task TASK-204.11.

## What Changes
- `ActionPendingIndicator` gets an opt-in prop `showLabel`. With it, the indicator shows the progress text as visible text next to the spinner.
- Three places use it: the sidebar thread row, the sidebar folder row, and the chat header next to the "Thread actions" button.
- The status keeps its accessible name. The visible text is hidden from assistive technology, so a screen reader does not read the text twice.
- Compact controls keep the spinner with a tooltip only: composer Send/Stop and Attach, attachment thumbnails, queued-message buttons, the Threads section tools, and the turn-wait chip.

## Capabilities
### Modified Capabilities
- `action-feedback`: rows and the header show the progress text next to the spinner; compact controls stay spinner-only.

## Impact
- `apps/desktop/src/app/actions/action-feedback.tsx`
- `apps/desktop/src/features/threads/sidebar.tsx` (thread row, folder row)
- `apps/desktop/src/features/threads/chat-header-actions.tsx`
- `apps/desktop/src/styles/actions.css`
- New test file `apps/desktop/tests/core/visible-action-progress.spec.ts`
