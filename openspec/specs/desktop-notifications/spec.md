# desktop-notifications Specification

## Purpose

Decides which events in which threads produce an operating-system notification, so the user is notified only when work is done or they are expected to act, and only by the thread that talks to them.

## Requirements

### Requirement: A finished run sends no notification

The app SHALL NOT send a notification when a run ends normally, in any thread, whatever its lifecycle role.

#### Scenario: A finished run in a background thread without a role sends nothing

- **WHEN** in a project without the lifecycle, thread A's run ends with a normal reply while the user has thread B selected
- **THEN** 5 seconds after the run ends the notification log holds no entry for thread A
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "a finished run in a background thread without a role sends nothing"`

### Requirement: A thread without a role notifies for failures and dialogs

A thread with no lifecycle role that is not being viewed SHALL send one notification when its run fails, carrying the error message, and one when it opens a dialog (confirm, select, input) or shows a warning or error notice that the MCP card did not take, carrying the dialog title or notice text. A run failure whose run ended on a provider refusal SHALL send no notification of its own; the provider's limit notification covers it.

#### Scenario: A failed run without a role notifies

- **WHEN** in a project without the lifecycle, thread A's run fails with an error while the user has thread B selected
- **THEN** the notification log holds exactly one entry for thread A, and it contains the error message
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "a failed run without a role notifies"`

#### Scenario: A dialog without a role notifies

- **WHEN** in a project without the lifecycle, thread A opens a confirm dialog titled "Needs your approval 4D" while the user has thread B selected
- **THEN** the notification log holds exactly one entry for thread A, and it contains "Needs your approval 4D"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "a dialog without a role notifies"`

### Requirement: Worker threads never notify

A thread with a lifecycle worker role (any role other than lead) SHALL NOT send any notification: not for a finished run, a failed run, a dialog or a notice. Its dialogs SHALL still appear in the worker thread. This SHALL still hold after the app restarts.

#### Scenario: A worker's finished run sends nothing

- **WHEN** a lead calls `create_child_thread` with a brief starting "Role: implementer | Effort: low | Task: Quiet task", and the worker's run ends with a normal reply while the lead is selected
- **THEN** 5 seconds after the worker's run ends the notification log holds no entry for the worker thread
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "a worker's finished run sends nothing"`

#### Scenario: A worker's failed run sends nothing

- **WHEN** a worker thread briefed as "Role: implementer" has its run fail with a model error while the lead is selected
- **THEN** 5 seconds after the failure the notification log holds no entry for the worker thread
- **AND** the lead's transcript holds a "[Worker run ended]" notice with `Status: failed`
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "a worker's failed run sends nothing"`

#### Scenario: A worker's dialog sends nothing but stays in the worker thread

- **WHEN** a worker thread briefed as "Role: reviewer" opens a confirm dialog titled "Worker dialog 6H" while the lead is selected
- **THEN** 5 seconds later the notification log holds no entry for the worker thread
- **AND** the app state lists a pending dialog titled "Worker dialog 6H" for the worker thread
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "a worker's dialog sends nothing but stays in the worker thread"`

#### Scenario: A worker stays silent after a restart

- **WHEN** a worker thread briefed as "Role: implementer" has finished its run, the app is quit and started again with the same data, the worker thread's session is loaded again, and it then shows an error notice "Worker notice 8J" while the lead is selected
- **THEN** 5 seconds later the notification log holds no entry for the worker thread
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "a worker stays silent after a restart"`

### Requirement: A pull request waiting for a merge notifies only through the merge card

A lead in stage monitor SHALL NOT send a notification of its own when its run ends. The user SHALL be notified when the pull request is ready by the merge card ("PR #N is ready. Merge it?"), which is a lead dialog, once per card.

#### Scenario: A ready pull request notifies once through its merge card

- **WHEN** a lead thread whose task state is stage monitor ends a run while `gh` reports pull request #21 as ready to merge and the app window is hidden, and the merge card appears
- **THEN** the notification log holds exactly one entry for the lead thread, and it contains "PR #21 is ready"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "a ready pull request notifies once through its merge card"`

#### Scenario: A lead in monitor without a ready pull request sends nothing

- **WHEN** a lead thread whose task state is stage monitor ends two runs in a row while no ready pull request exists and the app window is hidden
- **THEN** 5 seconds after the second run ends the notification log holds no entry for the lead thread
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "a lead in monitor without a ready pull request sends nothing"`

### Requirement: The lifecycle plugin owns the notification policy

The lifecycle plugin SHALL decide which threads are silent. The desktop notification manager and the thread notifier SHALL only apply a per-thread silence, and SHALL contain no lifecycle role or stage names.

#### Scenario: The plugin's decision covers every role

- **WHEN** the plugin's notification decision is asked for every role the plugin defines, and for a thread with no role
- **THEN** every role other than lead is silenced, and the lead and a thread with no role are not
- **Verified by:** `node --test --test-name-pattern "notification decision covers every role" plugins/lifecycle/test/notifications.test.ts`

#### Scenario: The notification manager knows no roles or stages

- **WHEN** the notification manager source and the thread notifier source are searched for the words lead, implementer, reviewer, babysitter, verifier, monitor and stage (verifier is an old role name)
- **THEN** none of them appears
- **Verified by:** `sh -c '! grep -n -w -i -E "lead|implementer|reviewer|babysitter|verifier|monitor|stage" apps/desktop/electron/platform/notification-manager.ts apps/desktop/electron/platform/thread-notifier.ts'`

### Requirement: Settings offer no finished-run notification

The notification settings SHALL offer "Background failures" and "Needs input or approval" and no "Background completion" toggle. Saved preferences that still contain a background completion value SHALL load, keeping the other two values.

#### Scenario: Settings show two notification toggles

- **WHEN** the user opens the notifications section of Settings
- **THEN** checkboxes labelled "Background failures" and "Needs input or approval" are visible and no element labelled "Background completion" exists
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "settings show two notification toggles"`

#### Scenario: Old saved preferences still load

- **WHEN** persisted preferences `{ backgroundCompletion: true, backgroundFailure: false, attentionNeeded: true }` are loaded
- **THEN** the loaded preferences are exactly `{ backgroundFailure: false, attentionNeeded: true }`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/notification-preferences.spec.ts --grep "old saved preferences still load"`

### Requirement: The lead notifies only when the user must act

A lead thread SHALL notify for its dialogs (including `ask_user`, the stage approval cards and the Done cards), for its warning and error notices other than those the MCP card took, for a run that starts to wait for an MCP server, and for its failed runs. It SHALL NOT notify when a turn simply ends.

#### Scenario: A lead turn that ends sends nothing

- **WHEN** a lead thread in stage build ends a run with a normal reply while the app window is hidden
- **THEN** 5 seconds after the run ends the notification log holds no entry for the lead thread
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "a lead turn that ends sends nothing"`

#### Scenario: A lead question notifies once

- **WHEN** a lead thread in stage discuss calls `ask_user` with the question "Pick one 2F?" while the app window is hidden
- **THEN** the notification log holds exactly one entry for the lead thread, and it contains "Pick one 2F?"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "a lead question notifies once"`

#### Scenario: A lead error notice notifies

- **WHEN** a lead thread in stage build shows an error notice "Usage limit 5K" while the app window is hidden
- **THEN** the notification log holds exactly one entry for the lead thread, and it contains "Usage limit 5K"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "a lead error notice notifies"`

#### Scenario: A lead failure notifies

- **WHEN** a lead thread in stage build has its run fail with a model error while the app window is hidden
- **THEN** the notification log holds exactly one entry for the lead thread, and it contains the error message
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "a lead failure notifies"`

### Requirement: The paired phone gets a push exactly when the desktop notifies for a thread

`ThreadNotifier` (`apps/desktop/electron/platform/thread-notifier.ts`) SHALL pick which thread events notify, by the rules of this spec. Each pick SHALL go to the desktop notification and to the phone push, with the same target thread. The phone push SHALL carry the thread id (`<workspace id>:<session id>`) and the desktop notification's title and body. An event the rules do not pick SHALL reach neither. Script run notifications SHALL stay desktop only.

#### Scenario: The phone push follows the desktop notification decision

- **WHEN** a `ThreadNotifier` with a recording desktop sink and a recording phone sink gets these events in order: for thread A (`w1:a`, no role) a normal `runCompleted`, an `info` notice, a `runFailed`, a `confirm` dialog and a `warning` notice; for a muted thread W a `runFailed` and a `select` dialog; for thread V, which the viewed check reports as viewed, a `runFailed`; for a workflow subtask lead L a `confirm` card of its subtask, whose target is the workflow thread F (`w1:f`); and then, with the "Needs input or approval" preference off, a `confirm` dialog for A
- **THEN** the desktop sink gets exactly four notifications, for A, A, A and F in this order
- **AND** the phone sink gets exactly four pushes, with the thread ids `w1:a`, `w1:a`, `w1:a` and `w1:f` in this order, and each push's title and body equal the title and body of the desktop notification at the same position
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-notifier.spec.ts -g "the phone push follows the desktop notification decision"`

#### Scenario: A pick reaches the running bridge process as a push input

- **WHEN** a `ThreadNotifier` gets `phonePushSink(() => owner)` as its phone sink, where `owner` is a `RemoteBridgeOwner` that runs a fake bridge process, and it gets a `runFailed` and then a normal `runCompleted` for thread A (`w1:a`)
- **THEN** the fake process gets exactly one message after the start message: `{"type":"input","input":{"type":"push","content":{"thread":"w1:a","title":<title>,"body":<body>}}}`, where `<title>` and `<body>` are the title and body of the desktop notification for that `runFailed`
- **WHEN** a second `ThreadNotifier` gets `phonePushSink(() => undefined)`, as while phone access is off, and gets a `runFailed` for thread A
- **THEN** it throws nothing and its desktop sink still gets the notification
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-notifier.spec.ts -g "a pick reaches the running bridge process as a push input"`

### Requirement: The phone push carries the quick answer of a card the sidebar would answer

For a card it notifies, `ThreadNotifier` SHALL add `quick` to the phone push when the `quickAnswers` switch is on and `quickAnswerDialog`, the sidebar's rule, gives that card for the owner thread's pending dialogs. `quick` SHALL hold the owner thread id, the request id and the options in order. Otherwise the push SHALL have no `quick`. The rest of the push and the desktop notification SHALL not change.

#### Scenario: The phone push carries the quick answer exactly when the sidebar rule gives the card

- **WHEN** a `ThreadNotifier` with a recording desktop sink and a recording phone sink gets, in order, these `hostUiRequest` events, each with an app state in which no thread is viewed:
  1. for thread A (`w1:a`), a select r1 "PR #21 is ready. Merge it?" with options "Merge and archive", "Merge, keep open" and "Not yet", marked `quickAnswer: true`, where A's pending dialogs are exactly that select and `quickAnswers` is true
  2. the same event and state, but `quickAnswers` is false
  3. for A, an unmarked select r2 with two options, A's only pending dialog, with `quickAnswers` true
  4. for A, a marked select r3 with four options, A's only pending dialog, with `quickAnswers` true
  5. for A, a marked select r5 with two options, where A's pending dialogs are a confirm r4 and r5, with `quickAnswers` true
  6. for the workflow subtask lead L (`w1:l`), a marked select r6 with options "Merge and archive", "Merge, keep open" and "Not yet", L's only pending dialog, whose notification target is the workflow thread F (`w1:f`), with `quickAnswers` true
- **THEN** the desktop sink gets six notifications and the phone sink gets six pushes, and each push's title and body equal those of the desktop notification at the same position
- **AND** push 1 has thread `w1:a` and `quick` equal to `{"thread":"w1:a","card":"r1","options":["Merge and archive","Merge, keep open","Not yet"]}`; push 6 has thread `w1:f` and `quick` equal to `{"thread":"w1:l","card":"r6","options":["Merge and archive","Merge, keep open","Not yet"]}`; pushes 2 to 5 have no `quick` key
- **WHEN** a `ThreadNotifier` gets `phonePushSink(() => owner)` as its phone sink, where `owner` is a `RemoteBridgeOwner` that runs a fake bridge process, and it gets event 1 with its state
- **THEN** the fake process gets exactly one message after the start message: `{"type":"input","input":{"type":"push","content":{"thread":"w1:a","title":<title>,"body":"PR #21 is ready. Merge it?","quick":{"thread":"w1:a","card":"r1","options":["Merge and archive","Merge, keep open","Not yet"]}}}}`, where `<title>` is the title of the desktop notification for that event
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-notifier.spec.ts -g "the phone push carries the quick answer exactly when the sidebar rule gives the card"`

### Requirement: The phone badge and dismissals follow the threads the phone marks "Needs you"

`waitingThreadCount(state)` (`apps/desktop/electron/remote/phone-badge.ts`) SHALL count the phone list rows that show "Needs you". `watchPhoneBadge` SHALL pass `{count, done}` at start and after each change where the count changed or a thread stopped waiting; `done` holds the sorted ids of threads, workers included, that left the waiting set. `RemoteBridgeOwner.setBadge` SHALL post the bridge input `badge`, and the latest count after each new bridge's start message.

#### Scenario: The waiting count and the stopped threads reach the bridge on every change and after a bridge restart

- **WHEN** `watchPhoneBadge` starts on a fake host with `phoneBadgeSink(() => owner)` as its sink, where `owner` is a `RemoteBridgeOwner` that runs a fake bridge process and the state has threads A (`ws:a`) and B (`ws:b`) in one project and no open dialog
- **AND** then, in order: A gets an open `confirm` dialog; B gets an open `select` dialog; B's title changes; A's dialog closes; a task lead L (`ws:l`) gets a worker K (`ws:k`) with an open `confirm` dialog; K's dialog closes; B's dialog closes
- **THEN** the fake process gets, after its start message, exactly these `badge` inputs in order, written as count and done: 0 `[]`; 1 `[]`; 2 `[]`; 1 `["ws:a"]`; 2 `[]`; 1 `["ws:k","ws:l"]`; 0 `["ws:b"]`, each as `{"type":"input","input":{"type":"badge","content":{"count":N,"done":[...]}}}`, and nothing for the title change
- **WHEN** phone access is turned off and on again, so the owner starts a new fake bridge process
- **THEN** the new process gets its start message and then the `badge` input with count 0 and done `[]`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-badge.spec.ts -g "the waiting count and the stopped threads reach the bridge on every change and after a bridge restart"`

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

### Requirement: An eject from the merge queue notifies

When the merge queue ejects a head to fixing, `ThreadNotifier` SHALL pick it for the task's lead thread like a failed run of that thread: the same target, the same viewed and muted rules. The body SHALL start with "Fixing before merge: " and end with the eject reason. The pick SHALL go to the desktop notification and to the phone push.

#### Scenario: An eject notifies the desktop and the phone once

- **WHEN** a `ThreadNotifier` with a recording desktop sink and a recording phone sink gets, in order, a merge queue eject for lead A (`w1:a`) with the reason "CI failed on a2 after one re-run: lint"; an eject for lead V, which the viewed check reports as viewed; and an eject for the workflow subtask lead L, whose notification target is the workflow thread F (`w1:f`)
- **THEN** the desktop sink gets exactly two notifications, for A and then F, and the body of the first is "Fixing before merge: CI failed on a2 after one re-run: lint"
- **AND** the phone sink gets exactly two pushes, with the thread ids `w1:a` and `w1:f` in this order, and each push's title and body equal those of the desktop notification at the same position
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-notifier.spec.ts -g "an eject notifies the desktop and the phone once"`

### Requirement: An MCP server that no run waits for sends no notification

A notice that the thread's MCP card took (pi's "MCP servers need attention" warning, and pi's answer to a reconnect the app asked for) SHALL send no notification and no push, in any thread.

#### Scenario: A signed-out or failed server that nobody waits for sends nothing

- **WHEN** in a project without the lifecycle, with the app window hidden, thread A gets pi's warning that lists server "srv" as needing sign-in and server "down" as failed, then Check again for "down" is started for A and pi answers with an error, and then A shows the warning "Disk almost full 7M"
- **THEN** 5 seconds later the notification log holds exactly one entry for thread A, and it contains "Disk almost full 7M"
- **AND** A's transcript has the MCP card with the rows "srv" and "down"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "a signed-out or failed MCP server that nobody waits for sends nothing"`

### Requirement: A run that waits for an MCP server notifies once

When a run starts to wait for an MCP server that its thread does not already wait for, `ThreadNotifier` SHALL send one notification to the Mac and the phone that names the server. Its target SHALL be the thread whose run waits. The rules for muted threads, viewed threads and the "Needs input or approval" preference SHALL apply. A failed or cancelled sign-in while the run still waits SHALL NOT notify again.

#### Scenario: A run that starts to wait notifies once and names the server

- **WHEN** a `ThreadNotifier` with a recording desktop sink and a recording phone sink gets an `mcpWaitStarted` event with the servers "github" for thread A (no role, `w1:a`), with "github" and "linear" for helper H (a child thread with no role, `w1:h`), with "github" for the lead L of a workflow subtask (`w1:l`), with "github" for a muted worker W, with "github" for thread V that is actively viewed, and, with the "Needs input or approval" preference off, with "github" for A
- **THEN** the desktop sink gets exactly three notifications, for A, H and L in this order, with these threads' titles and the bodies `Waiting for MCP server "github"`, `Waiting for MCP servers "github" and "linear"` and `Waiting for MCP server "github"`
- **AND** the phone sink gets exactly three pushes, with the thread ids `w1:a`, `w1:h` and `w1:l`, the same titles and bodies, and no `quick`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-notifier.spec.ts -g "a run that starts to wait for an MCP server notifies once and names it"`
