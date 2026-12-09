# Proposal

## Why

While an agent waited on a question card, the user typed a reply and sent it. The reply vanished. A second send failed with "Session is already streaming. Specify deliverAs ('steer' or 'followUp') to queue the message." The user had to click a card option to unblock the thread. The card also lost its "or type a reply below" hint.

The root cause is a status bug from the move of pi into runtime processes. A workspace sync runs in the shared workspace runtime process. That process holds no thread. So the sync writes `idle` into the catalog for every thread of the workspace, including a thread whose turn is still running in its family process. The window runs this sync each time it gains focus. A thread that waits on a question sends no new events, so it stays `idle` in the app until its turn ends. The composer then sends the reply as a new prompt, and pi refuses it.

A second bug made the first reply vanish instead of failing visibly. When the composer sends, it clears itself, and 350 ms later it saves the empty composer as the thread's draft. When main is slow, that save lands after a failed send has put the text back. It wipes the restored text and the error.

## What Changes

- A workspace sync no longer changes the status of a thread that is already in the catalog. Only the runtime that holds a thread, and main's reset at launch or after a lost process, set it.
- When the user sends from the composer and pi reports the thread as busy, the app queues the message as for a running thread, even if the app showed the thread idle. A reply to an open question then closes the question and steers the turn. The "Session is already streaming" error no longer reaches the user.
- Sending no longer saves the cleared composer as the draft. Main clears the saved draft itself when it accepts the message. A failed send keeps its text and its error.

## Capabilities

### New Capabilities

- `composer-send`: What happens to a message the user sends from the composer: where it goes when pi is busy, and that a failed send keeps its text and its error.

### Modified Capabilities

- `runtime-processes`: A workspace sync keeps each thread's status.

## Impact

- `packages/catalogs/src/node/json-catalog-store.ts`: `replaceWorkspaceSessions` keeps stored statuses.
- `packages/session-driver/src`: a shared error code for "pi is busy with this thread".
- `packages/pi-sdk-driver/src/session-supervisor.ts`: the busy refusal carries that code.
- `apps/desktop/electron/conversation/app-store-composer.ts`: the user's submit falls back to the queue path on that code.
- `apps/desktop/src/features/conversation/hooks/use-composer-draft-sync.ts`, `use-session-composer.tsx`, `apps/desktop/src/app/App.tsx`: the submit clears the composer without saving the empty draft.
- New e2e file `apps/desktop/tests/core/question-card-reply.spec.ts`, and a new test in `apps/desktop/tests/core/composer-draft-sync.spec.ts`.
- Out of scope: the approval card's content, the `ask_user` wording, other card types, and messages from other agents to a thread the app wrongly shows idle (see design.md).
