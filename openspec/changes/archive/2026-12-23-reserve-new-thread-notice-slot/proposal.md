## Why

On the New thread screen the composer moves while pi starts. The "Starting pi..." line sits above the prompt box, and the screen centers its content. When the line goes away, the composer moves up by half the line's height. A model notice can show for a moment and move it again. The Start thread button moves from y 597.5 to y 571 within 50 to 100 ms after the screen opens. A click pressed during the move releases outside the button, so no click fires and the start is lost. TASK-395 (PR #212) found this.

## What Changes

- The New thread screen gets a fixed-height slot above the prompt box. It always takes the height of one status line, whether it shows something or not.
- "Starting pi..." and the model notice render inside the slot. Nothing below the slot moves when they come or go.
- A model notice longer than one line keeps to one line in the slot. Its description ends with an ellipsis, and the full description shows as a tooltip (`title`).

Not changing: the wording of the notices, the open-thread view, and the centered look of the New thread screen.

## Capabilities

### New Capabilities

- `new-thread-notice-slot`: the New thread screen keeps its composer still while the status line and the model notice come and go.

### Modified Capabilities

None.

## Impact

- `apps/desktop/src/features/threads/new-thread-view.tsx`: wraps the `topNotice` content in the slot.
- `apps/desktop/src/styles/new-thread.css`: slot styles.
- `apps/desktop/src/features/settings/model-onboarding-notice.tsx`: the description gets a `title` with its full text. The open-thread banner gets the same tooltip, and nothing else changes there.
- New test file `apps/desktop/tests/core/new-thread-notice-slot.spec.ts`.
