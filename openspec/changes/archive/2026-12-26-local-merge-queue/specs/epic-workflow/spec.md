## MODIFIED Requirements

### Requirement: A workflow lead follows the workflow's rules

pi-gui SHALL start each lead with the app-owned flag `pi-gui-workflow-lead` set to the workflow thread's session id, keeping the project's other flags. With it, the lifecycle plugin SHALL give the lead a "workflow lead" section and, in Task state, the workflow thread's id: decisions go to `ask_user`; the workflow's answer counts as the user's; its cards are answered in the workflow thread; merges go through the merge queue on a standing approval; blocked merges and ejects go to the workflow.

#### Scenario: A workflow lead gets the workflow rules, and other leads do not

- **WHEN** the lifecycle plugin runs a lead at stage discuss once with the flag `pi-gui-workflow-lead` set to "wf-1" and once without it, and in each run the lead's run starts and the lead calls `ask_user` with the question "Which way?" and a fake card that answers "Lazy picker"
- **THEN** with the flag, the system prompt contains the heading "You lead a subtask of an epic workflow", the texts "counts as the user's answer", "standing approval to merge", "merge queue" and "send_message_to_thread", and the Task state message contains the line "- Workflow thread: session id wf-1"; and the `ask_user` reply is `The workflow thread answered "Which way?" with: Lazy picker. For this task this counts as the user's answer.`
- **AND** with the flag, the system prompt does not contain "merge-approved"
- **AND** without the flag, neither the system prompt nor the Task state message contains "You lead a subtask of an epic workflow" or "Workflow thread: session id", and the reply is `The user answered "Which way?" with: Lazy picker`
- **AND** in both runs the card's options include `askUser: true`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/workflow-lead.test.ts "a workflow lead gets the workflow rules, and other leads do not"`

### Requirement: A workflow lead's safe pull request is merged without a card

For a lead with the flag `pi-gui-workflow-lead`, starting the workflow SHALL be the standing approval to merge. When its run settles at monitor with a ready pull request and no open blocking finding, the plugin SHALL record a merge approval without archive, emit one `pi-gui:merge-queue-join`, send one displayed `merge-queued` message with no turn, and show no card. Otherwise, or after the user removed it from the queue, it SHALL do none of these. Other leads follow the merge card rules.

#### Scenario: A workflow lead's ready, green pull request is merged with no card, and a blocked one is not

- **WHEN** the lifecycle plugin runs leads at stage monitor whose fake `gh` reports PR #21: a lead with the flag `pi-gui-workflow-lead`, the pull request open, not a draft, mergeable, with one passed check, and a review log whose only finding is closed, whose run settles twice, and once more after its session is reopened; the same with one failed check; the same with one check still in progress; the same with an open `- [ ] BLOCKING:` finding in the review log; and a lead without the flag with the ready pull request
- **THEN** the first lead's task state records a merge approval for 21 without archive, `pi-gui:merge-queue-join` was emitted exactly once for it with `pr` 21, it got exactly one `merge-queued` message, displayed, not starting a turn and containing "PR #21", and it got no card and no `merge-approved` message
- **AND** the leads with the failed check, the check in progress and the open finding got no message, no join and no card
- **AND** the lead without the flag got the card "PR #21 is ready. Merge it?", no message and no join
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-card.test.ts "a workflow lead's ready, green pull request is merged with no card, and a blocked one is not"`
