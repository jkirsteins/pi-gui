## ADDED Requirements

### Requirement: A subtask lead asks the workflow thread before it merges

A subtask lead at monitor with a ready pull request SHALL offer the same merge card as any other task lead. The card SHALL go to the workflow thread like every other card of a lead. The "Merge" setting of the workflow thread SHALL say who decides: the user on "Ask me", the workflow lead on "Lead decides". Before a Merge answer the task SHALL NOT join the merge queue.

#### Scenario: A subtask lead's merge card goes through the workflow thread, and the answer comes back

- **WHEN** in the desktop app the lead of TASK-1.2 is idle at monitor with a ready PR #21, and "Merge" is "Ask me" for the workflow thread
- **THEN** the workflow lead gets the card as a message, and the workflow thread shows the workflow lead's own card about "PR #21 is ready. Merge it?"; until the user answers, TASK-1.2 has no merge approval and is not in the merge queue
- **AND** after the user picks the option whose answer is "Merge, keep open", TASK-1.2's task state records the merge approval `{ pr: 21, archive: false }` and TASK-1.2 is in the merge queue
- **AND** in a second run with "Merge" on "Lead decides", the user gets no card, the workflow thread shows one decision entry decided by the workflow lead, TASK-1.2's task state records `{ pr: 21, archive: false, by: "agent" }`, and TASK-1.2 is in the merge queue

#### Scenario: The workflow thread's instructions treat a merge card like any other card

- **WHEN** the workflow agent's instructions are built with every decision type on "Ask me", and again with "Merge" on "Lead decides"
- **THEN** both contain "A lead's merge card follows the Merge setting, like any other card." and "A merge approval puts the pull request in the merge queue, which merges it once every required check passed on a commit that holds the latest base."
- **AND** both contain "When their reply means one of the answers the card takes, give that answer exactly as the card writes it. Otherwise give their words."
- **AND** neither contains "You never approve a merge" or "merges a lead's pull request by itself"

### Requirement: A merge approval says when an agent gave it

A Merge answer that an agent decided SHALL be recorded as an agent's approval, on a live card and on a card shown again after a restart. An answer SHALL count as the user's only when the user picked it on the agent's card about it, or closed that card with no pick and the agent then passes it on as the user's. An answer that is not one of the card's options SHALL approve nothing, and SHALL reach the lead as a message that starts its turn.

#### Scenario: The merge card records an agent's answer, and other text reaches the lead

- **WHEN** the lifecycle plugin runs a lead at monitor with a ready PR #21, and the merge card is answered "Merge, keep open" by an agent; in fresh worktrees the same answer comes from the user, the same answer by an agent comes as the restored answer of a card shown again, and the card is answered "Wait for TASK-1.3 first."
- **THEN** the first and third record `{ pr: 21, archive: false, by: "agent" }`, emit one join each and send one `merge-queued` message each that contains "The workflow lead approved merging PR #21"
- **AND** the second records `{ pr: 21, archive: false }`, and its message contains "The user approved merging PR #21"
- **AND** the fourth records no approval and emits no join, and the lead gets one displayed message that starts a turn and contains "Wait for TASK-1.3 first." and "the merge is not approved"

#### Scenario: An answer counts as the user's only after the user answered or closed a card about it

- **WHEN** "Merge" is "Lead decides" for a workflow thread, and its agent answers three merge cards of its leads with "Merge, keep open" and `decided_by` "user": the first with no card put to the user, the second after the user closed the agent's card about it with no pick, and the third is answered by the user's pick on the agent's card
- **THEN** the first lead's card gets the answer with `byAgent: true`, and the second and the third get it with no `byAgent`
- **AND** the message that tells the agent about the closed card contains "When their reply means one of the answers the card takes, give that answer exactly as the card writes it. Otherwise give their words."

## MODIFIED Requirements

### Requirement: A workflow lead follows the workflow's rules

pi-gui SHALL start each lead with the app-owned flag `pi-gui-workflow-lead` set to the workflow thread's session id, keeping the project's other flags. With it, the lifecycle plugin SHALL give the lead a "workflow lead" section and, in Task state, the workflow thread's id. The section SHALL say: decisions go to `ask_user`; all cards, the merge card included, are answered in the workflow thread, and those answers count as the user's; blocked merges and ejects go to the workflow.

#### Scenario: A workflow lead gets the workflow rules, and other leads do not

- **WHEN** the lifecycle plugin runs a lead at stage discuss once with the flag `pi-gui-workflow-lead` set to "wf-1" and once without it, and in each run the lead's run starts and the lead calls `ask_user` with the question "Which way?" and a fake card that answers "Lazy picker"
- **THEN** with the flag, the system prompt contains the heading "You lead a subtask of an epic workflow", the texts "counts as the user's answer", "Your merge card is one of these cards", "merge queue" and "send_message_to_thread", and the Task state message contains the line "- Workflow thread: session id wf-1"; and the `ask_user` reply is `The workflow thread answered "Which way?" with: Lazy picker. For this task this counts as the user's answer.`
- **AND** with the flag, the system prompt contains neither "merge-approved" nor "standing approval"
- **AND** without the flag, neither the system prompt nor the Task state message contains "You lead a subtask of an epic workflow" or "Workflow thread: session id", and the reply is `The user answered "Which way?" with: Lazy picker`
- **AND** in both runs the card's options include `askUser: true`

## REMOVED Requirements

### Requirement: A workflow lead's open pull request joins the merge queue without a card

**Reason**: The user decided that a subtask's merge is a question like any other. Starting a workflow is no longer an approval to merge.
**Migration**: None. Set "Merge" to "Lead decides" for the workflow thread to have the workflow lead approve merges.
