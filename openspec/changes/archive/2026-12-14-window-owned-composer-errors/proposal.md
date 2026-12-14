## Why

Three composer bugs lose what the user sees or types (backlog TASK-281.17, epic TASK-281).

1. Some composer errors come from the window itself, for example "Image is larger than 10 MB." on a drop or paste, or a `/tree` argument error. The window writes them into its copy of main's app state. The next state push from main replaces that copy, so the error banner vanishes a few milliseconds after it shows.
2. A New thread start that fails slowly shows its error on a newer New thread screen, after the user reopened New thread and typed a new draft. The success path already checks that the answer belongs to the current screen. The failure path does not.
3. When an older send fails while a newer send is pending, the older text goes back into the composer. When the newer send is then rejected, its rollback sees a non-empty composer and keeps its text out. The newer text is lost.

## What Changes

- The window keeps its own composer errors in its own React state, outside the state main pushes. A push from main never clears them.
- A window error belongs to the thread that was open when it was set. It clears when the user sends, when an attachment is accepted, or when the user selects another thread. Typing does not clear it. There is no close button (the user's decision).
- While a window error exists, the banner shows it instead of main's error.
- A failed New thread start shows its error only when the answer belongs to the current New thread screen.
- A send's rollback can replace text that an older send's rollback put back. It still never replaces text the user typed.

Out of scope: a close button, which errors main sets, the draft-on-thread-switch work of TASK-281.27, and broader rework of state pushes.

## Capabilities

### New Capabilities

- `composer-window-errors`: errors the window sets on the thread composer stay through state pushes and clear only on the user's actions.

### Modified Capabilities

- `action-feedback`: adds "A late failed start shows no error on a newer New thread screen".
- `composer-send`: adds "An older failed send never keeps a newer failed send's text out".

## Impact

- `apps/desktop/src/features/conversation/hooks/use-session-composer.tsx`: window error state, its clears, and the rollback rule.
- `apps/desktop/src/app/App.tsx`: the composer banner reads the window error first.
- `apps/desktop/src/features/threads/hooks/use-new-thread-controller.tsx`: the screen check on the failure path.
- Tests: a new `apps/desktop/tests/core/composer-window-errors.spec.ts`, one new test each in `new-thread-start.spec.ts` and `composer-responsive-actions.spec.ts`. `composer-image-limits.spec.ts` drops its wait for a push.
