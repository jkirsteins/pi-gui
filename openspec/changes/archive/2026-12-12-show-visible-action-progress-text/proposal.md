## Why

A slow desktop action shows a small spinner after 150 ms. Its progress text ("Archiving...", "Pinning...", "Renaming...") is only the spinner's accessible name and hover tooltip. Nothing readable is visible without hovering. TASK-204 asks that long work shows visible progress text. This is backlog task TASK-204.11.

## What Changes

- `ActionPendingIndicator` gets an opt-in prop `showLabel`. With it, the indicator shows the progress text as visible text next to the spinner.
- Three places use it: the sidebar thread row, the sidebar folder row, and the chat header next to the "Thread actions" button.
- The status keeps its accessible name. The visible text is hidden from assistive technology, so a screen reader does not read the text twice.
- When several actions are pending in one place, that place shows one spinner and one progress text. The text is that of the pending action that comes last in a fixed order, not the one started last. The order on a thread row and in the header is: rename, pin, unpin, archive, restore, mark as read. On a folder row it is: rename, remove, hide or detect icon, create worktree, remove worktree. So with archive and pin both pending, a thread row shows "Archiving...". Every pending action keeps its own status with its accessible name and tooltip.
- At narrow sidebar widths the text stays readable:
  - The progress text is never narrower than 28 px (or the whole text, when shorter). It cuts off with an ellipsis.
  - On a thread row, the title keeps at least 40 px. The text takes the place of the time, and of the worktree icon on a worktree thread.
  - On a folder row, the "Run a script" and "New thread" buttons step aside for the text while the row is neither hovered nor keyboard-focused. On hover or keyboard focus the buttons come back, the text is hidden, and the spinner with its tooltip stays. The "Workspace actions" button always stays. The user chose this.
- Compact controls keep the spinner with a tooltip only: composer Send/Stop and Attach, attachment thumbnails, queued-message buttons, the Threads section tools, and the turn-wait chip.

## Capabilities

### Modified Capabilities

- `action-feedback`: rows and the header show the progress text next to the spinner, readable at every sidebar width, with one spinner and one text per place; compact controls stay spinner-only.

## Impact

- `apps/desktop/src/app/actions/action-feedback.tsx`
- `apps/desktop/src/features/threads/sidebar.tsx` (thread row, folder row)
- `apps/desktop/src/features/threads/chat-header-actions.tsx`
- `apps/desktop/src/styles/actions.css`
- New test file `apps/desktop/tests/core/visible-action-progress.spec.ts`
