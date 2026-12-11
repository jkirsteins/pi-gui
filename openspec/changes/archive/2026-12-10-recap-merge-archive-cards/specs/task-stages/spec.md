## MODIFIED Requirements

### Requirement: A ready pull request is offered for merging

When a lead's turn settles in monitor with a UI and a ready pull request, the system SHALL show a question card whose title's first line is "PR #<number> is ready. Merge it?", with the options "Merge" and "Not yet", without waiting and without the lead being told to ask. "Merge" SHALL add a displayed `merge-approved` message naming the pull request and start a turn; "Not yet" and closing SHALL do nothing.

#### Scenario: A ready monitor lead is offered the merge card

- **WHEN** the lifecycle extension is loaded with a fake `pi` in a temporary git task worktree in the monitor stage, the session holds the lead role, the context has a UI, a fake `gh` first on `PATH` prints a ready pull request numbered 21, and `agent_settled` is fired while the fake `select` never answers
- **THEN** the `agent_settled` handler returns, and `select` was called once with a title whose first line is "PR #21 is ready. Merge it?" and the options "Merge" and "Not yet"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-card.test.ts "a ready monitor lead is offered the merge card without waiting for the answer"`

#### Scenario: No merge card when it does not apply

- **WHEN** `agent_settled` is fired for a lead in the monitor stage whose fake `gh` prints a draft pull request, for a lead in the review stage with a ready pull request, for a session holding the implementer role in the monitor stage with a ready pull request, and for a lead in the monitor stage with a ready pull request but no UI
- **THEN** `select` is never called
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-card.test.ts "no merge card when the pull request is not ready, outside monitor, for a worker, or without a UI"`

#### Scenario: Merge approves, Not yet and closing do nothing

- **WHEN** the merge card is answered with "Merge", then offered again and answered with "Not yet", then offered again and closed without an answer
- **THEN** after "Merge" exactly one message was sent, with custom type `merge-approved`, shown in the thread, content naming "PR #21", and set to start a turn
- **AND** "Not yet" and closing sent nothing more
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-card.test.ts "merge sends a displayed merge-approved message that starts a turn, not yet and closing send nothing"`

#### Scenario: The merge card in the app

- **WHEN** the desktop app opens a task worktree in the monitor stage with the real lifecycle plugin, a scripted model and a fake `gh` first on `PATH` that prints a ready pull request numbered 21, and the user starts a lead thread
- **THEN** a card "PR #21 is ready. Merge it?" with "Merge" and "Not yet" is shown above the message box, the thread's row shows the waiting mark, and the send button reads "Send message"
- **AND** clicking "Merge" shows the `merge-approved` message in the thread and the model receives it as the next user message
- **AND** in a second run, typing a message while the card is open closes the card before the model replies, and after that reply exactly one merge card is open
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/merge-card.spec.ts`
