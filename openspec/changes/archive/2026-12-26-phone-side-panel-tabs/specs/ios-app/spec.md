## REMOVED Requirements

### Requirement: The thread screen opens the thread's intent in a sheet

**Reason**: The Intent button and its sheet become the side panel button and sheet, whose first tab is the intent. The new requirement "The thread screen has a side panel whose first tab is Intent" replaces it and keeps its scenarios, reworded for the new button.
**Migration**: None. The UI tests change in the same commit.

## MODIFIED Requirements

### Requirement: A workflow row shows the Workflow tag and its progress line

A row with `workflow_progress` SHALL show a "Workflow" tag (`thread-<id>-workflow`), styled like the stage badge, before the stage badge. It SHALL show the text on a line under the title (`thread-<id>-progress`), and SHALL follow changes to it. A row without it SHALL show neither. The demo's epic row SHALL show the progress of its own board, and approving its design SHALL update the row. The demo texts are in design.md, Decision 7.

#### Scenario: Workflow rows show the tag and the progress line, other rows do not

- **WHEN** the user taps "Try demo" and the thread list shows
- **THEN** within 10 seconds `thread-demo-8-workflow` exists with the label "Workflow", and `thread-demo-8-progress` exists with the label "1 of 6 merged - 1 needs you - 1 failed", the desktop's text for the board of "Run epic TASK-30"
- **AND** the top of `thread-demo-8-progress` is at or below the bottom of `thread-demo-8-title`
- **AND** the tag `thread-demo-8-workflow` is right of the title or below it
- **AND** `thread-demo-12-progress` has the label "0 of 1 merged - 1 running", and `thread-demo-12-workflow` lies left of `thread-demo-12-stage` on the same line
- **AND** neither `thread-demo-1-workflow` nor `thread-demo-1-progress` exists
- **WHEN** the user opens "Run epic TASK-30", taps the side panel button, taps `workflow-approve`, waits until `workflow-designs` is gone, taps "Done" and goes back to the thread list
- **THEN** `thread-demo-8-progress` has the label "1 of 6 merged - 1 failed - 1 running"
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testWorkflowRowsShowTheTagAndProgress`

### Requirement: UI test runs reuse one simulator per worktree

`ios.mjs test` SHALL run the UI tests on one simulator named `pi-ios-test <repository root>`. It SHALL create that simulator when none is available, and boot it when it is not booted. Before each run it SHALL uninstall the app `me.kirsteins.pi` and reset the simulator's keychain. It SHALL NOT shut down or delete a simulator that answers. `ios.mjs prune-simulators` SHALL delete every `pi-ios-test /...` simulator whose folder no longer exists, and nothing else.

#### Scenario: A second run reuses the worktree's simulator and resets the app

- **WHEN** `ios.mjs test --no-build --only <test>` runs twice with a fake `xcrun` and a fake `xcodebuild` that pass, and the fake `xcrun` lists the devices it created
- **THEN** both runs exit 0
- **AND** the fake `xcrun` got exactly one `simctl create`, with the name `pi-ios-test <repository root>`, and no `simctl delete` and no `simctl shutdown`
- **AND** the fake creates the device shut down, as `simctl` does, so the first run boots it with `simctl boot <udid>` and `simctl bootstatus <udid> -b`, and the second run, which finds it booted, sends no `simctl boot`
- **AND** before each `xcodebuild` call the fake `xcrun` got `simctl uninstall <udid> me.kirsteins.pi` and `simctl keychain <udid> reset`
- **Verified by:** `node --test --test-name-pattern="a second run reuses the worktree simulator and resets the app" apps/ios/scripts/ios.test.mjs`

#### Scenario: Prune deletes only the simulators of removed worktrees

- **WHEN** the fake `xcrun` lists `pi-ios-test <existing folder>`, `pi-ios-test <missing folder>` and `iPhone 17`, and `ios.mjs prune-simulators` runs
- **THEN** it exits 0, and the fake `xcrun` got `simctl delete` only for the simulator of the missing folder
- **Verified by:** `node --test --test-name-pattern="prune deletes only the simulators of removed worktrees" apps/ios/scripts/ios.test.mjs`

## ADDED Requirements

### Requirement: Demo UI tests open a row only after it is on screen

The demo UI tests SHALL open a thread only after its row is on screen, scrolling the list up or down as needed, and SHALL check that the thread they tapped is the one that opened. The tests SHALL NOT depend on where a row sits in the demo list. Details are in design.md, Decision 10.

#### Scenario: The pill and quiet-mark demo tests pass whatever the demo row order

- **WHEN** the demo lists the quiet-mark rows and the queue thread above "Run epic TASK-30", as it does today, and the UI tests `testTaskPillsAndReadOnlyWorker`, `testWorkerPillsShowTheirModelMark` and `testQuietMarksShowOnRowsAndPills` run
- **THEN** each test scrolls until the row it needs is on screen
- **AND** at its end the quiet-mark test goes back to the list, scrolls down to its last row, "Plan the docs site" (demo-12), checks that "Add an offline banner" (demo-1, in the first project) is not on screen, then scrolls back up and opens it
- **AND** after each tap on a row, the navigation bar shows that row's title
- **AND** all three tests pass
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testTaskPillsAndReadOnlyWorker && node apps/ios/scripts/ios.mjs test --no-build --only PiUITests/DemoTests/testWorkerPillsShowTheirModelMark && node apps/ios/scripts/ios.mjs test --no-build --only PiUITests/DemoTests/testQuietMarksShowOnRowsAndPills`

### Requirement: UI test runs of one worktree take turns and replace a simulator that does not answer

Runs of `ios.mjs test` in one worktree SHALL take turns through a kernel file lock that the run and every process it starts hold. The lock SHALL be free only when the last of them ends, also when the run itself is killed. A silent `simctl` reset call SHALL make the run delete the simulator and use a new one, once. When the delete fails or the new one is silent too, the run SHALL fail with a clear error before any `xcodebuild` call. Details are in design.md, Decision 8.

#### Scenario: Parallel test runs of one worktree take turns, and a simulator that does not answer is replaced

- **WHEN** two `ios.mjs test --no-build --only <test>` runs start at the same time with one temporary `PI_IOS_TEST_LOCK` file, a fake `xcrun`, and a fake `xcodebuild` that passes after 2 seconds and records when it starts and ends
- **THEN** both runs exit 0, and the second `xcodebuild` starts after the first one ends
- **WHEN** a run is killed with SIGKILL while its `xcodebuild` runs, and a new run starts at once
- **THEN** the new run's `xcodebuild` starts only after the killed run's `xcodebuild` has ended, and the new run exits 0 within 10 seconds of that end
- **WHEN** `PI_IOS_SIMCTL_MS` is 1000, the fake `xcrun` hangs on `simctl uninstall` for the first simulator only, and a run starts
- **THEN** the fake `xcrun` got `simctl shutdown <udid>` and `simctl delete <udid>` for the first simulator and one more `simctl create`, `xcodebuild` ran on the new simulator, and the run exits 0
- **WHEN** the fake `xcrun` hangs on `simctl uninstall` for every simulator, and a run starts
- **THEN** the run exits non-zero, its error output contains "The new test simulator did not answer either.", and `xcodebuild` never ran
- **WHEN** the fake `xcrun` hangs on `simctl uninstall` for the first simulator and fails `simctl delete`, and a run starts
- **THEN** the run exits non-zero, its error output contains "Could not delete the test simulator FAKE-UDID", the fake `xcrun` got no second `simctl create`, and `xcodebuild` never ran
- **Verified by:** `node --test --test-reporter=tap --test-name-pattern="^parallel test runs of one worktree take turns and a simulator that does not answer is replaced$" apps/ios/scripts/ios.test.mjs | grep -Eq "^ok [0-9]+ - parallel test runs of one worktree take turns and a simulator that does not answer is replaced$"`

### Requirement: The thread screen has a side panel whose first tab is Intent

Every thread screen SHALL show a side panel button: a sidebar icon at the top right, labelled "Side panel". It SHALL open a sheet with a "Done" button and a row of tabs. "Intent" SHALL be the first tab of every thread. It SHALL show the intent's note, if any, above the intent text, with diagrams drawn, and the empty line when there is no intent. It SHALL follow live changes. Details are in design.md, Decision 6.

#### Scenario: The Intent tab shows the confirmed understanding with its diagram, the same in the lead and its worker

- **WHEN** the user starts the demo, opens "Run epic TASK-30", taps the "TASK-30.1" pill (the subtask lead "Add a pricing page"), taps the side panel button, taps "Done", taps the "Designer" pill and taps the side panel button again
- **THEN** both times the sheet shows the Intent tab selected and no Workflow tab, a text containing "pricing page", no `intent-note`, and one element whose identifier starts with `diagram-mermaid:` with the value "loaded"
- **AND** both times the diagram element has the same identifier
- **AND** after "Done" the sheet is gone and `read-only-notice` shows
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testIntentTabShowsTheUnderstandingInLeadAndWorker`

#### Scenario: A plain thread's side panel has only the Intent tab, with the note, the first message or the empty line

- **WHEN** the user starts the demo and, in turn, opens "Write the release notes", "Add an offline banner" and "Ship the docs", and in each taps the side panel button, checks the sheet, taps "Done" and goes back
- **THEN** each sheet has the `side-panel-tab-intent` tab, selected, and no `side-panel-tab-workflow`
- **AND** in "Write the release notes", `intent-note` reads "Not confirmed yet." and is above the first text of the Intent tab
- **AND** in "Add an offline banner", there is no `intent-note` and the Intent tab shows the text "Question 0", that thread's first user entry
- **AND** in "Ship the docs", which holds no user message, `intent-note` reads "No intent yet. It shows the first message once there is one."
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testPlainThreadSidePanelHasOnlyTheIntentTab`

#### Scenario: The open Intent tab follows a live change of the intent

- **WHEN** the user starts the demo, opens "Write the release notes", sends "Confirm it", and at once taps the side panel button, and keeps the sheet open
- **THEN** right after the tap, `intent-note` reads "Not confirmed yet."
- **AND** within 20 seconds, without closing the sheet, `intent-note` is gone and the sheet shows the heading "Release notes" and a text containing "2.0 release notes"
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testIntentTabFollowsALiveChange`

#### Scenario: The side panel button keeps the layout and touch rules

- **WHEN** the UI tests walk the thread "Approve the dark mode design" and the running thread "Add an offline banner", both of which show the side panel button
- **THEN** no element leaves the window or overlaps another, by the probe's rules, and the side panel button is at least 44 points wide and 44 points high
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/LayoutTests/testScreensDoNotOverlapOrClip && node apps/ios/scripts/ios.mjs test --no-build --only PiUITests/LayoutTests/testControlsAreBigEnoughToTap`

### Requirement: A workflow thread's side panel has a Workflow tab with the board

A workflow thread's sheet SHALL have a second tab, "Workflow", and SHALL open on it. The tab SHALL show the board worded like the desktop board, and SHALL follow live changes. Tapping a row or an attention item that names a lead SHALL close the sheet and open that lead. The approve button SHALL approve every listed design. Other threads SHALL have no Workflow tab. Details are in design.md, Decision 6.

#### Scenario: A workflow thread's side panel opens on the Workflow tab and shows the board

- **WHEN** the user starts the demo, opens "Run epic TASK-30" and taps the side panel button
- **THEN** the sheet has the tabs `side-panel-tab-intent` and `side-panel-tab-workflow`, Intent left of Workflow, and Workflow is selected
- **AND** the board shows the title "Workflow: TASK-30", "1 of 6 done", "1 needs you", "1 failed" and "1 of 1 slots in use"
- **AND** `workflow-attention-TASK-30.3`, whose label contains "TASK-30.3 failed", is above `workflow-attention-TASK-30.1`, whose label contains "TASK-30.1 needs you"
- **AND** `workflow-step-1`'s label contains "Plans and prices" and "1 of 3 done", `workflow-step-2`'s label contains "Checkout" and "0 of 3 done", and both have the value "expanded"
- **AND** the rows have these values: `workflow-row-TASK-30.1` "Needs you", `workflow-row-TASK-30.3` "Failed", `workflow-row-TASK-30.4` "Waiting on TASK-30.1", `workflow-row-TASK-30.5` "Blocked: TASK-30.3 ended without a merge" and `workflow-row-TASK-30.6` "Ready - queued"; `workflow-error-TASK-30.3` reads "The checks failed: 2 tests did not pass."; there is no `workflow-row-TASK-30.2`, and `workflow-done-fold-1` reads "1 done"
- **AND** `workflow-designs` shows "Designs ready for approval" and "Add a pricing page", and `workflow-approve` reads "Approve 1 design"
- **WHEN** the user taps `workflow-done-fold-1`, then taps `workflow-step-2`, then taps `side-panel-tab-intent`
- **THEN** after the first tap `workflow-row-TASK-30.2` has the value "Done"; after the second `workflow-step-2` has the value "collapsed" and there is no `workflow-row-TASK-30.4`; after the third the Intent tab is selected and shows the text "Question 0"
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testWorkflowSidePanelOpensOnTheBoard`

#### Scenario: Tapping a subtask row or an attention item opens its lead

- **WHEN** the user starts the demo, opens "Run epic TASK-30", taps the side panel button and taps `workflow-row-TASK-30.1`; then taps the "Workflow" pill, taps the side panel button and taps `workflow-attention-TASK-30.1`
- **THEN** in the sheet `workflow-row-TASK-30.3`, whose subtask has no lead, is not enabled
- **AND** after each tap on TASK-30.1 the sheet is gone, the "TASK-30.1" pill is selected and the "Chat with Workflow" button shows
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testWorkflowSidePanelOpensASubtaskLead`

#### Scenario: Approving the listed designs from the phone updates the open board

- **WHEN** the user starts the demo, opens "Run epic TASK-30", taps the side panel button and taps `workflow-approve`, and keeps the sheet open
- **THEN** within 10 seconds `workflow-designs` is gone, `workflow-row-TASK-30.1` has the value "Running", there is no `workflow-attention-TASK-30.1`, and the board shows "1 running" and no "needs you"
- **AND** the sheet stayed open on the Workflow tab
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testWorkflowSidePanelApprovesTheListedDesigns`
