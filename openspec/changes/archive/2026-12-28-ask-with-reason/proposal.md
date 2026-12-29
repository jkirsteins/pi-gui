## Why

A thread whose "Other questions" is on "Lead decides" had no way to put a question to the user. Its `ask_user` showed no card and took the lead's own decision. When only the user could answer, for example their taste in an art style or a text they asked to confirm, the agent wrote the question in its reply and ended its turn. pi-gui sees no question in reply text: the row showed activity, because a subtask lead still waited, and no question mark. The user found the question only by opening the thread.

Found in the Songster epic workflow on 2026-12-27 and 2026-12-28. No backlog task is linked; the user asked for this change directly.

## What Changes

- **`ask_user` takes `ask_reason`.** With it, a lead or a workflow thread asks the user although the question's type is on "Lead decides". The card shows as on "Ask me".
- **The card shows the reason.** Its context starts with "Why you are asked: <reason> (<type> is set to Lead decides.)".
- **The instructions say when.** Only when the answer is the user's own to give: their taste, or something they said they want to decide or confirm. They also say never to put a question to the user in the reply text.
- **A live check.** `plugins/lifecycle/test/live/ask-reason.live.mjs` runs the lead's model against the real plugin and the real workflow instructions and counts how often it asks with a reason, decides, or asks in text. It is not part of CI.

Not changing: who a card goes to, the decision types, the remote protocol, the phone app. The reason is part of the card's text, so the phone shows it with no change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lead-decisions`: `ask_user` with `ask_reason`.
- `role-instructions`: the lead's rule.
- `epic-workflow`: the workflow agent's instructions.
- `sub-thread-cards`: the notice for a sub-thread card on "Lead decides".

## Impact

- `plugins/lifecycle`: `extensions/lifecycle.ts` (`ask_user`), `src/decisions.ts`, `src/ask.ts`, `prompts/lead.md`, tests, the live check.
- `apps/desktop`: `electron/workflows/workflow-agent-prompt.ts`, `electron/workflows/app-store-workflows.ts`, tests.
