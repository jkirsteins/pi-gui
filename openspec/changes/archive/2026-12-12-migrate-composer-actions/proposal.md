# Proposal

## Why

The composer still calls Electron's main process through the old `updateSnapshot` path. Send, Stop, attachments and queued-message buttons give no feedback while main is slow, a second click can send a second request, and a failed request only shows in the shared error banner. TASK-204.2 built a shared action helper for exactly this. This change (backlog TASK-204.6, epic TASK-281) moves every composer action onto it.

A plain move does not work for Send. Main answers a new-turn send only when the whole agent turn ends. With the helper as it is, Send would stay busy for the whole turn and every follow-up sent during the turn would be skipped. So the helper gets one small generic addition: a running action can end its pending state early, and a late failure is still reported.

## What Changes

- The action helper lets a running action end its pending state before its request settles. A failure that comes after that still shows as the action's inline error.
- Send counts as pending until main takes the message: until the thread shows as running, or until main answers, whichever comes first. During that time Send is busy, shows "Sending..." after 150 ms, and a second Send or Enter runs nothing and keeps any new text in the composer.
- The second click of a double click on the Send/Stop button never stops a run, even when the button turned into Stop between the two clicks.
- A failed send puts the text back (existing rules) and shows the error in an alert under the composer, also when the failure comes after the thread already showed as running.
- Stop, picking files, dropping files, removing an attachment, and the queued-message actions (edit, cancel edit, delete, steer) use the helper. Each shows its progress text on its own control or row and shows its error inline. Each runs once while pending, except dropping files: two drops are two requests, and both reach main.
- A clipboard image pasted into the composer uses the same per-thread "add attachments" action as a drop. It is covered by the check that every composer call to main goes through the helper.
- Unchanged: the draft-save rules, annotation undo, optimistic hiding of sent attachments, follow-up and steer queueing while a turn runs, and the `composer-send` scenarios.
- Not in this change: model and thinking-level selection (TASK-204.8), the shared `lastError` banner (TASK-204.9), and any change to main or the session driver.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `action-feedback`: adds early release of a pending action, and requirements for the composer's Stop, attachment and queued-message actions.
- `composer-send`: adds how long a send counts as pending, how a double click on Send/Stop behaves, and that a failed send shows its error under the composer.

## Impact

- Renderer: `apps/desktop/src/app/actions/action-tracker.ts`, `use-desktop-actions.ts`, `action-keys.ts`; `apps/desktop/src/features/conversation/hooks/use-session-composer.tsx`, `composer-panel.tsx`, `composer-surface.tsx`, `queued-composer-messages.tsx`; three prop lines in `apps/desktop/src/app/App.tsx` (it must stay within its 1440-line lint limit).
- Tests: new `apps/desktop/tests/core/composer-responsive-actions.spec.ts`, new `apps/desktop/tests/unit/composer-action-calls.spec.ts`, one new test in `apps/desktop/tests/unit/action-tracker.spec.ts`, and three error lookups in `apps/desktop/tests/core/composer-draft-sync.spec.ts` (see design.md, Decision 7).
- No change to main, preload, IPC contracts or the session driver.
