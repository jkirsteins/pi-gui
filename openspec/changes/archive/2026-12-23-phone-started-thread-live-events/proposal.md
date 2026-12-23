## Why

A thread started from the phone is never listened to by the desktop. Main does not subscribe to its session before it sends the first message. So the runtime drops every event of the run: assistant text, tool calls, the `ask_user` question and the transcript items. The phone and the Mac both show a blank thread with no card. Opening the thread later does not help: the cached transcript stays empty and the runtime does not send a question that is already open. The user sees nothing for hours until they press Stop.

## What Changes

- A phone start subscribes main to the new session before it sends the first message, in Local and Worktree mode, whatever the desktop window shows.
- When main starts to listen to a thread it was not listening to, it reloads the thread's transcript from the runtime instead of trusting its cached copy.
- When main subscribes to a session, the runtime sends every question that is still waiting for an answer, so the card appears and can be answered.

Not changing: how threads started on the Mac or by an agent behave, and how cards, answers and Stop work. The iOS app is not part of this change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `desktop-remote-api`: a phone-started thread is listened to before its first message is sent, so its work and its question reach the phone and the Mac live.
- `session-update-events`: a thread that main starts to listen to late shows its output so far and its open question.

## Impact

- `apps/desktop/electron/workspace/app-store-worktree.ts` (`startThreadFromPhone`).
- `apps/desktop/electron/application/app-store.ts` (`ensureSessionReady`, a new test hook method).
- `apps/desktop/electron/main.ts` (one test hook).
- `packages/pi-sdk-driver/src/session-supervisor.ts` (pending dialogs keep their request; `subscribe` sends them again).
- Tests: new `apps/desktop/tests/core/phone-start-live.spec.ts`; the fake host in `apps/desktop/tests/unit/phone-start.spec.ts` gains `ensureSessionReady`.
