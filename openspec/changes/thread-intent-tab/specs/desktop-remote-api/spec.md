## ADDED Requirements

### Requirement: The phone gets the open thread's intent and its changes

Main SHALL put the listed subscribed thread's intent, from the same `readThreadIntent`, in the snapshot's `intent`, and SHALL send a change with the new `intent` whenever it differs from the last one sent. Without a listed subscribed thread there SHALL be no `intent`. The text SHALL be cut on a character boundary so that its JSON string form is at most 16384 bytes, followed by " [trimmed]". An intent that makes the snapshot too big SHALL go in a follow-up change on the snapshot's `seq`.

#### Scenario: The phone gets the worker's intent and the confirmed understanding live

- **WHEN** a phone view's fake store has a task lead L in a task worktree with a worker W (a child link from L with role "designer"); L's first user message is "Show the goal."; the fake task state of that worktree has no `understanding`; the phone sends `subscribe` with W's id; then the fake task state gets the `understanding` "## Goal\n\nShow it." and the store renames L to "[Design] Intent demo"; then the phone sends `subscribe` with no thread
- **THEN** the first snapshot's `intent` is `{ kind: "unconfirmed", text: "Show the goal." }`
- **AND** after the rename, one change is sent whose `intent` is `{ kind: "understanding", text: "## Goal\n\nShow it." }`
- **AND** the snapshot for no thread has no `intent`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-view.spec.ts -g "the phone gets the worker's intent and the confirmed understanding live"`

#### Scenario: A long intent is cut and every message still fits

- **WHEN** a subscribed thread in a fake store with 400 listed threads has the understanding of 20000 bytes of "é" characters, and the phone sends `subscribe` with that thread's id
- **THEN** every message sent is at most 65519 bytes
- **AND** exactly one of the messages with that snapshot's `seq` carries `intent`, whose `kind` is "understanding" and whose `text` ends with " [trimmed]", is at most 16394 bytes, and before the suffix is a whole number of "é" characters
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-view.spec.ts -g "a long intent is cut and every message still fits"`

#### Scenario: An intent of control characters is cut by its JSON size

- **WHEN** a subscribed thread's understanding is 16384 ESC characters (U+001B, 6 bytes each in JSON), and the phone sends `subscribe` with that thread's id; then the understanding becomes 16384 "x" characters followed by 16384 ESC characters and the store emits a state
- **THEN** every message sent is at most 65519 bytes
- **AND** the snapshot's `intent` and the following change's `intent` each have a `text` ending with " [trimmed]" whose `JSON.stringify` is at most 16384 bytes plus the bytes of the suffix
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-view.spec.ts -g "an intent of control characters is cut by its JSON size"`

#### Scenario: The phone follows a task state write that changes no title

- **WHEN** a phone view is subscribed to task lead L, whose fake task state has no `understanding`; then the fake task state gets the `understanding` "## Goal" and the store emits a state in which only L's workspace `taskStateRevision` changed
- **THEN** one change is sent whose `intent` is `{ kind: "understanding", text: "## Goal" }`, and it has no `threads`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-view.spec.ts -g "the phone follows a task state write that changes no title"`
