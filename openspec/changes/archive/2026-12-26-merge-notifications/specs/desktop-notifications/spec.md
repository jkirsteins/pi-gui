## ADDED Requirements

### Requirement: A merge the user did not approve is announced once

When `set_stage` to done finds the pull request merged, and the saved approval for it is marked as made by the lead or the thread is a workflow subtask lead with a saved approval for it, the lifecycle plugin SHALL announce the merge once per pull request, also after a restart. When a Done card follows, it SHALL put the merge line in that card's heading and mark the card `alwaysNotify`. Otherwise it SHALL emit `pi-gui:merge-notice` with the merge line. Other merges SHALL not be announced.

#### Scenario: A lead-decided merge puts its merge line in the first Done card

- **WHEN** a task lead with no decision host, whose state holds a merge approval for PR #21 marked as made by the lead, calls `set_stage` to done with the summary "Ships it.\nMore detail." while `gh` reports PR #21 merged and the base is `main`, and the Done card is closed with no answer
- **AND** the lead calls `set_stage` to done again and the Done card is closed with no answer again
- **AND** a new instance of the lifecycle plugin is loaded on the same worktree, as after a restart, and calls `set_stage` to done once more
- **THEN** no `pi-gui:merge-notice` event is emitted
- **AND** the first Done card's title starts with the line "PR #21 merged into main by the lead's decision. Ships it. Mark ship it done?" and its dialog options hold `alwaysNotify: true`
- **AND** the second and third Done cards' titles start with the line "PR #21 merged. Mark ship it done?" and their dialog options hold no `alwaysNotify`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-done-approval.test.ts "a lead-decided merge puts its merge line in the first Done card"`

#### Scenario: A lead-decided merge with Done on Lead decides sends one merge notice

- **WHEN** a task lead with a host that answers `merge` and `done` as "lead" settles in monitor while PR #21 is ready and has no open blocking finding, then `gh` reports PR #21 merged and the lead calls `set_stage` to done with the summary "Ships it." and a valid `lead_decisions.done` entry, then calls `set_stage` to done again
- **THEN** no event `pi-gui:merge-notice` is emitted after the settle, no card is shown, and exactly one is emitted in all, with `{ "sessionId": "s", "body": "PR #21 merged into main by the lead's decision. Ships it." }`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lead-decisions.test.ts "a lead-decided merge with Done on Lead decides sends one merge notice"`

#### Scenario: A workflow merge sends one merge notice

- **WHEN** a workflow subtask lead settles in monitor while PR #21 is open, ready and has no open blocking finding, then `gh` reports PR #21 merged and the lead calls `set_stage` to done with the summary "Ships it."
- **THEN** no `pi-gui:merge-notice` event is emitted after the settle, no card is shown, and exactly one is emitted after `set_stage`, with `{ "sessionId": "s", "body": "PR #21 merged into main on the workflow's standing approval. Ships it." }`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-done-approval.test.ts "a workflow merge sends one merge notice"`

#### Scenario: A merge the user approved is not announced

- **WHEN** a task lead in monitor gets the merge card for PR #21, the user picks "Merge, keep open", `gh` then reports PR #21 merged and the lead calls `set_stage` to done
- **AND** a second task lead with no saved merge approval calls `set_stage` to done while `gh` reports PR #21 merged, and the Done card is approved
- **THEN** neither lead emits a `pi-gui:merge-notice` event, and the second lead's Done card title starts with the line "PR #21 merged. Mark ship it done?" and its dialog options hold no `alwaysNotify`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-done-approval.test.ts "a merge the user approved is not announced"`

### Requirement: The desktop announces a merge the same way on the Mac and the phone

For a merge notice the desktop SHALL show one notification with the target thread's title and the notice body, and SHALL send one phone push with the same thread, title and body. A card marked `alwaysNotify` SHALL notify as other cards do, but whatever the "Needs input or approval" setting is. Both SHALL send nothing while the user views the target thread.

#### Scenario: A merge notice and a marked Done card reach the Mac and the phone the same way

- **WHEN** a `ThreadNotifier` with a recording desktop sink and a recording phone sink, in a state where thread L (`w1:l`) is titled "ship it" and the notification preferences are `{ backgroundFailure: false, attentionNeeded: false }`, gets in order: `notifyMerge` for L with the body "PR #21 merged into main by the lead's decision. Ships it." while L is not viewed; the same call while the viewed check reports L as viewed; a `hostUiRequest` select d0 for L titled "PR #21 merged into main by the lead's decision. Ships it. Mark ship it done?" with `alwaysNotify: true`, while L is still viewed; a `hostUiRequest` select for L, no longer viewed, titled "PR #21 merged into main by the lead's decision. Ships it. Mark ship it done?\n\nShips it." with `alwaysNotify: true`; and an unmarked select for L titled "PR #21 merged. Mark ship it done?"
- **THEN** the desktop sink gets exactly two notifications, both with target L and title "ship it", with the bodies "PR #21 merged into main by the lead's decision. Ships it." and "PR #21 merged into main by the lead's decision. Ships it. Mark ship it done?" in this order
- **AND** the phone sink gets exactly two pushes, each with thread `w1:l` and the title and body of the desktop notification at the same position
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-notifier.spec.ts -g "a merge notice and a marked Done card reach the Mac and the phone the same way"`

#### Scenario: A merge notice event reaches main for the thread that sent it

- **WHEN** a thread's orchestration extension runs with `createRuntimeOrchestrationBridge` over a channel to `createOrchestrationHostHandlers` with a recording main bridge, and the bus gets `pi-gui:merge-notice` first with another thread's session id, then with no session id, then with the thread's own session id and the body "PR #21 merged."
- **THEN** main's `mergeNotice` is called exactly once, for the thread's own folder and session id, with the body "PR #21 merged."
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/runtime-bridges.spec.ts -g "a merge notice event reaches main for the thread that sent it"`
