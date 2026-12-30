## MODIFIED Requirements

### Requirement: The thread list shows the Merge queue section and approved lines, and the thread screen the thread's place

The thread list SHALL always show one "Merge queue" row (`merge-queue-toggle`) above the projects, closed at first. The row SHALL show the title and the core's `merge_queue_row.summary_text`, in the warning color when `attention` is true. A tap SHALL send `ToggleMergeQueue`. While the row is open, the section SHALL also show one group per lane (label, activity, and when paused its pause text and Resume) and one row per task (title, step text, Leave queue). A row tap SHALL open its thread. `merge_queue_error` SHALL show under the row, open or closed. A listed thread row with `merge_status` SHALL show it on a line under its title. A row with `queue_mark` SHALL show the mark's text inside its stage badge. A queued thread SHALL show its place above the composer with Leave queue.

#### Scenario: The simulator app shows the merge queue from a real desktop, opens a thread from it, leaves and resumes

- **WHEN** a desktop with phone access on a local relay, the real lifecycle plugin, a scripted model and a fake `gh` first on `PATH` has a plain thread "Alpha" and three task leads at stage monitor: "Task A" (PR #21 of acme/widgets into jk, whose branch lacks the base tip), "Task B" (PR #22 of acme/widgets into jk) and "Task D" (PR #24 of acme/tools into jk, whose branch holds the base tip); it starts with a saved `merge-queue.json` that holds the paused lane "acme/old into jk" with no tasks; the merge cards of A, B and D are answered "Merge, keep open" in that order; then the fake `gh` reports D's check run "lint" failed, and the desktop test runs merge queue passes until D is fixing CI; and the simulator app is paired with it
- **THEN** in the app, within 180 seconds, `merge-queue` exists above the first project header; `merge-queue-toggle` has the label "Merge queue, Lane paused, 1 merging, 1 waiting, 1 fixing" and the value "collapsed"; and `merge-lane-acme/widgets:jk` does not exist
- **AND** after the user taps `merge-queue-toggle`, it has the value "expanded", and the section holds `merge-lane-acme/widgets:jk` (label "acme/widgets into jk"), `merge-lane-acme/tools:jk` (label "acme/tools into jk") and `merge-lane-acme/old:jk` (label "acme/old into jk")
- **AND** `merge-lane-acme/widgets:jk-activity` has the label "Active"; in that lane A's row `merge-row-<A's id>` shows "Task A" and "Updating the branch" above B's row, which shows "Waiting for its turn"; D's row in the tools lane shows "Fixing CI"; and the old lane shows "Paused after 3 ejects in a row" and the button `merge-lane-acme/old:jk-resume`
- **AND** in the project list `thread-<A's id>-merge-status` has the label "Approved for merge - updating with base", B's "Approved for merge - 2 of 2 in queue" and D's "Approved for merge - fixing CI"; the top of A's line is at or below the bottom of `thread-<A's id>-title`; and `thread-<Alpha's id>-merge-status` does not exist
- **AND** `thread-<A's id>-stage` has the label "Queued"; `thread-<A's id>-queue-mark` has the label "Head", B's "2" and D's "Fixing"; and `thread-<Alpha's id>-queue-mark` does not exist
- **AND** after the user taps B's row in the Merge queue section, B's thread screen opens and shows `merge-queue-status` with "acme/widgets into jk" and "Approved for merge - 2 of 2 in queue", not "Head", and the button `merge-queue-leave` above the composer
- **AND** after the user taps `merge-queue-leave`, `merge-queue-status` no longer exists; after the user goes back, B's row in the section and `thread-<B's id>-merge-status` no longer exist, A's and D's lines are unchanged, and `merge-queue-toggle` has the label "Merge queue, Lane paused, 1 merging, 1 fixing"
- **AND** after the user taps `merge-lane-acme/old:jk-resume`, `merge-lane-acme/old:jk` no longer exists and `merge-queue-toggle` has the label "Merge queue, 1 merging, 1 fixing"
- **AND** after the user taps `merge-queue-toggle` again, `merge-lane-acme/widgets:jk` no longer exists, and the toggle has the value "collapsed" and the same label
- **AND** on the desktop afterwards B's task state has no merge approval, B's transcript has one `merge-queue-left` message that contains "removed", the merge queue has no lane "acme/old into jk", and the XCUITest run ended with exit code 0
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/production/ios-app.spec.ts -g "the simulator app shows the merge queue from a real desktop, opens a thread from it, leaves and resumes"`

#### Scenario: With no lane the Merge queue row reads Empty and opens to nothing

- **WHEN** the desktop of the scenario "The simulator app shows the glass shell of a paired desktop", whose merge queue has no lane, is paired with the simulator app and the thread list shows
- **THEN** `merge-queue-toggle` has the label "Merge queue, Empty" and the value "collapsed", and its bottom edge is above the title of the row "Alpha"
- **AND** after the user taps `merge-queue-toggle`, it has the value "expanded" and no element whose identifier starts with `merge-lane-` exists
- **AND** after the user taps it again, it has the value "collapsed" and the label "Merge queue, Empty"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/production/ios-app.spec.ts -g "the simulator app shows the glass shell of a paired desktop"`

## ADDED Requirements

### Requirement: The thread's decisions are a tab of its side panel

The thread screen's top bar SHALL hold the title and the side panel button, and no Decisions button. The side panel of a thread with `can_decide` SHALL have a tab "Decisions" (`side-panel-tab-decisions`) after the other tabs. The side panel of any other thread SHALL have no such tab. The tab SHALL show one row per decision type with its label, its value and a pinned mark, and SHALL offer "Ask me", "Lead decides" and, when pinned, "Use project default". The app SHALL send `OpenThreadDecisions` when the tab shows, and `CloseDecisions` when the user leaves the tab or closes the panel. The project's "Lead decisions" SHALL stay a sheet of the thread list.

#### Scenario: A task lead pins and resets a decision in the Decisions tab

- **WHEN** in the run of the scenario "The simulator app answers a worker's card in its lead and shows the worker's label" the card bar of the task lead thread "Lead" has closed and the thread is still open
- **THEN** no `thread-decisions` exists; after the user taps `side-panel-button`, `side-panel-tab-decisions` exists, `side-panel-tab-intent` is selected and no `decision-row-question` exists
- **AND** after the user taps `side-panel-tab-decisions`, it is selected, `decision-value-question` has the label "Ask me" and no `decision-pinned-question` exists
- **AND** after the user taps `decision-pick-question-lead`, `decision-value-question` has the label "Lead decides" and `decision-pinned-question` exists
- **AND** after the user taps `decision-pick-question-default`, `decision-value-question` has the label "Ask me" and `decision-pinned-question` no longer exists
- **AND** after the user taps `side-panel-tab-intent`, `decision-row-question` no longer exists; and after the user taps `side-panel-done`, the panel is gone
- **AND** the XCUITest run exits with code 0
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/production/ios-app.spec.ts -g "the simulator app answers a worker's card in its lead and shows the worker's label"`

#### Scenario: A plain thread has no Decisions button and no Decisions tab

- **WHEN** in the run of the scenario "The simulator app shows the glass shell of a paired desktop" the user has opened the plain thread "Alpha"
- **THEN** no `thread-decisions` exists
- **AND** after the user taps `side-panel-button`, `side-panel-tab-intent` exists and `side-panel-tab-decisions` does not; and after the user taps `side-panel-done`, the panel is gone
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/production/ios-app.spec.ts -g "the simulator app shows the glass shell of a paired desktop"`
