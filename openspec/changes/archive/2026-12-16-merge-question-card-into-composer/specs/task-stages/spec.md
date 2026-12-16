## MODIFIED Requirements

### Requirement: A ready pull request is offered for merging, with the archive choice

When a lead's turn settles in monitor with a UI and a ready pull request, the plugin SHALL show, without waiting, the card "PR #<number> is ready. Merge it?" with the options "Merge and archive", "Merge, keep open" and "Not yet", taking a note. A Merge option SHALL record a merge approval for that number with its archive choice, and add a displayed `merge-approved` message that starts a turn and ends with any note. "Not yet" SHALL remove the approval and pass on any note.

#### Scenario: A ready monitor lead is offered the merge card

- **WHEN** the lifecycle extension is loaded with a fake `pi` in a temporary git task worktree in the monitor stage, the session holds the lead role, the context has a UI, a fake `gh` first on `PATH` prints a ready pull request numbered 21, and `agent_settled` is fired while the fake `select` never answers
- **THEN** the `agent_settled` handler returns, and `select` was called once with a title whose first line is "PR #21 is ready. Merge it?", the options "Merge and archive", "Merge, keep open" and "Not yet", and an `onNote` function
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-card.test.ts "a ready monitor lead is offered the merge card without waiting for the answer"`

#### Scenario: No merge card when it does not apply

- **WHEN** `agent_settled` is fired for a lead in the monitor stage whose fake `gh` prints a draft pull request, for a lead in the review stage with a ready pull request, for a session holding the implementer role in the monitor stage with a ready pull request, and for a lead in the monitor stage with a ready pull request but no UI
- **THEN** `select` is never called
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-card.test.ts "no merge card when the pull request is not ready, outside monitor, for a worker, or without a UI"`

#### Scenario: The merge options record the approval, Not yet removes it, and a note reaches the lead

- **WHEN** the merge card for PR #21 is answered with "Merge and archive"; then offered again and answered with "Merge, keep open" and the note "bump the version"; then offered again and answered with "Not yet"; then answered with "Not yet" and the note "wait for QA"; then closed without an answer
- **THEN** after "Merge and archive" exactly one message was sent, with custom type `merge-approved`, shown in the thread, content naming "PR #21", and set to start a turn, and the task state records a merge approval for 21 with archive
- **AND** after "Merge, keep open" a second `merge-approved` message was sent whose content ends with "The user added: bump the version", and the task state records a merge approval for 21 without archive
- **AND** the first "Not yet" sent nothing and left no recorded merge approval; the second "Not yet" sent one displayed message, set to start a turn, whose content contains "Not yet" and "wait for QA"; and closing sent nothing more
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-card.test.ts "the merge options record the approval, not yet removes it, and a note reaches the lead"`

#### Scenario: The merge card in the app

- **WHEN** the desktop app opens a task worktree in the monitor stage with the real lifecycle plugin, a scripted model and a fake `gh` first on `PATH` that prints a ready pull request numbered 21, and the user starts a lead thread
- **THEN** a card "PR #21 is ready. Merge it?" with the options "Merge and archive", "Merge, keep open" and "Not yet" is shown in the message box above its text field, the thread's row shows the waiting mark, and the send button reads "Send message"
- **AND** ticking "Merge, keep open", typing "bump the version" in the message box and clicking the send button shows one `merge-approved` message in the thread, and the model receives it as the next user message, ending with "The user added: bump the version"
- **AND** in a second run, typing "wait for QA" in the message box with no option ticked and clicking the send button closes the card, the model's next input is the user message "wait for QA", no second `merge-approved` message is shown, and after that reply exactly one merge card is open
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/merge-card.spec.ts`
