# disk-space-pause Specification

## Purpose

TBD - created by archiving change disk-space-pause. Update Purpose after archive.

## Requirements

### Requirement: The lowest free space on the disks pi-gui uses sets the disk level

While the disk pause is on, main SHALL read every 5 seconds the free bytes of its data folder, its worktrees folder and each open project's folder. The lowest readable value SHALL decide (1 GB is 10^9 bytes). The level SHALL be critical below "Disk almost full below", low below "Low disk space below", else normal. A level SHALL end only at 2 GB or more above its mark. Turning the pause off SHALL make the level normal and stop the readings.

#### Scenario: Readings move the level between normal, low and critical with a 2 GB margin

- **WHEN** the disk pause is on with "Low disk space below" 50 and "Disk almost full below" 10, the monitor reads three folders D, W and P through a fake reader, and the readings in GB of D, W and P are, one sample at a time: (200, 200, 60), (200, 200, 49.9), (200, 200, 51.9), (200, 200, 52), (200, 9.9, 52), (200, 11.9, 52), (200, 12, 52), (200, 9, 52), (200, 200, 200), and then (200, 200, failed)
- **THEN** the level after each sample is normal, low, low, normal, critical, critical, low, critical, normal and normal, and the free space the monitor reports after each sample is the lowest readable value
- **AND** after the monitor starts with a fake timer, it reads at once and then every 5 seconds, and after the disk pause is turned off the level is normal and the timer is stopped
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/disk-space.spec.ts -g "readings move the level between normal, low and critical with a 2 GB margin"`

### Requirement: The turn gate holds starts by the disk level

At the low level the gate SHALL hold, with the reason "disk-low", the starts the load pause holds (scheduled runs, reviewers, babysitters), but not a start of a viewed thread, and the load floor SHALL NOT release them. At the critical level it SHALL hold every start, also the user's own, with the reason "disk-critical". "Resume anyway" SHALL grant a held start at any level. When the level falls, held starts SHALL be granted in the usual order. A paused tree SHALL show no disk reason.

#### Scenario: The low level holds low-priority starts and the critical level holds every start

- **WHEN** the limit is 10, thread X runs, the disk level is low, and starts are requested in this order: a scheduled-task run S, a child R whose brief starts with "Role: reviewer", a child Y whose brief starts with "Role: babysitter", a lead L, an ordinary thread O, a reviewer child V while V is viewed, and a user start U
- **THEN** S, R and Y are held with the reason "disk-low", and L, O, V and U are granted
- **AND** with the load pause on, the load high and "Always allow at least" 20, S, R and Y still have the reason "disk-low"
- **AND** after "Resume anyway" for R, R is granted
- **AND** after the level turns critical, a user start for idle thread B, an agent start for lead L2 and a start for thread V2 while V2 is viewed are held with the reason "disk-critical", S and Y have the reason "disk-critical", and a start for thread P in a paused tree has no reason
- **AND** after "Resume anyway" for B, B is granted while the level is still critical
- **AND** after the level turns low, L2 and V2 are granted and S and Y are held with the reason "disk-low", and after the level turns normal, S and Y are granted in that order
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/turn-gate.spec.ts -g "the low disk level holds low-priority starts and the critical level holds every start"`

### Requirement: The critical level stops running turns and keeps them paused until Resume

When the level turns critical, main SHALL pause every running top-level tree that is not paused, with the cause "disk", and stop every running thread at once, as "Stop now" does, keeping its queue. A tree the user paused SHALL keep its cause. The cause SHALL survive a restart. A tree with the cause "disk" SHALL NOT continue on its own when the level falls, also after a restart. It SHALL stay paused until Resume, which SHALL continue each stopped thread with the disk note.

#### Scenario: A critical level stops every running tree and keeps the trees it paused until Resume

- **WHEN** the pause owner has these top-level trees: A runs, and its child A1 runs with one queued message; B runs; U was paused by the user and is idle; Q runs and the user asked it to pause; and top-level thread I is idle; and the owner is told the level is critical
- **THEN** A and B are paused with the cause "disk", U and Q keep the cause "user", and I is in no tree
- **AND** the owner stops exactly A, A1, B and Q, each with its queue kept, and A1's queued message is unchanged
- **AND** the saved pause file lists A and B with the cause "disk" and U and Q with no cause
- **AND** after the runs of A, A1, B and Q end and the owner is told the level is low, then normal, the owner continues no thread, and A, B, U and Q are still paused
- **AND** after Resume for A, the owner continues A and A1, each with the note "Resumed after the disk was almost full: the current step was stopped before it finished.", and A is no longer paused while B is still paused
- **AND** a new owner that loads the file saved while the level was critical has A and B paused with the cause "disk", and when it is told the level is normal it continues no thread
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-pause.spec.ts -g "a critical disk level stops every running tree and keeps the trees it paused until Resume"`

### Requirement: Held and stopped threads show the disk pause and can be resumed

A thread held for the disk SHALL show in its sidebar row (`data-sidebar-indicator="paused"`) and header "Paused - low disk space" or "Paused - disk almost full", with "Resume anyway". A thread of a disk tree SHALL show "Paused - disk almost full" with "Resume anyway" while the level is critical, then "Paused - disk was almost full" with "Resume" (`data-sidebar-indicator="user-paused"`). At the critical level a user message to an idle thread SHALL wait in its queue, and arrive once.

#### Scenario: A full disk stops a running turn and holds new messages; the messages go on when space returns, the stopped thread on Resume

- **WHEN** thread A's model reply with one tool call is held, the user sends "queued A 1" in A's composer, threads B and C are idle, and the test feeds a free-space reading of 8 GB through the main-process test hook
- **THEN** A's sidebar row has `data-sidebar-indicator="paused"` and a status mark titled "Paused - disk almost full", A's header shows "Paused - disk almost full" and a "Resume anyway" button, and A's view shows "queued A 1" as a `queued-composer-message` row
- **AND** after the user sends "hello B 2" in B's composer and "hello C 3" in C's composer, each view shows its message as a `queued-composer-message` row, the headers of B and C show "Paused - disk almost full" and "Resume anyway", and the model gets no request for A, B or C within 3 seconds
- **AND** after the user clicks "Resume anyway" in C's header, C's requests hold "hello C 3" exactly once and C gets its reply, while the test has fed no other reading
- **AND** after the test feeds 11 GB, the model gets no request for A or B within 3 seconds
- **AND** after the test feeds 13 GB, B's requests hold "hello B 2" exactly once, A's sidebar row has `data-sidebar-indicator="user-paused"` and a status mark titled "Paused - disk was almost full", A's header shows "Paused - disk was almost full" and a "Resume" button, and the model gets no request for A within 3 seconds
- **AND** after the user clicks "Resume" in A's header, A's next request holds "Resumed after the disk was almost full: the current step was stopped before it finished." exactly once, A's requests then hold "queued A 1" exactly once, and A's row has no `data-sidebar-indicator` of `paused` or `user-paused`
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/disk-space.spec.ts -g "a full disk stops a running turn and holds new messages; the messages go on when space returns, the stopped thread on Resume"`

### Requirement: A new thread waits before its setup while the disk is almost full

A thread start, from the window or the phone, that begins while the level is critical SHALL first run a step "Waiting for disk space". The step SHALL end when the level is no longer critical. Then the usual steps SHALL run, and the first message SHALL be sent once.

#### Scenario: A worktree start waits for disk space and goes on when space returns

- **WHEN** the desktop app runs with a scripted model in a git project, the test feeds a free-space reading of 8 GB, and the user picks Worktree, types "Say hello" and clicks Start thread
- **THEN** the window shows `[data-testid="thread-start"]` with the text "Say hello", its only step row reads "Waiting for disk space" and has `data-state="running"`, and `git worktree list --porcelain` in the project lists only the project's own checkout
- **AND** after the test feeds 60 GB, the step row "Waiting for disk space" has `data-state="done"`, the window then shows the conversation, and its transcript has exactly one user message "Say hello" and the scripted reply
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/disk-space.spec.ts -g "a worktree start waits for disk space and goes on when space returns"`

### Requirement: The desktop shows a disk banner in every view

While the level is low or critical, the window SHALL show a banner (`[data-testid="disk-space-banner"]`, `data-level` set to the level) at the top of every view. Its title SHALL give the level and the free space, with one decimal below 10 GB. Its detail SHALL say what waits and the free space at which the level ends. At the normal level the banner SHALL be gone.

#### Scenario: Low disk pauses a scheduled run and the banner shows in every view

- **WHEN** the test feeds a free-space reading of 40 GB and a scheduled task then fires its run into a new thread
- **THEN** the banner has `data-level="low"`, the title "Low disk space: 40 GB free" and the detail "Scheduled runs, reviewers and babysitters wait until 52 GB is free."
- **AND** the scheduled run's sidebar row has `data-sidebar-indicator="paused"` and a status mark titled "Paused - low disk space", with that thread selected its header shows "Paused - low disk space" and "Resume anyway", and the model gets no request that holds the task's instruction
- **AND** after the test feeds 8 GB, the banner has `data-level="critical"`, the title "Disk almost full: 8.0 GB free" and the detail "Running threads were stopped. Nothing new starts until 12 GB is free. Free up space on your Mac."
- **AND** after the user opens Settings, the banner still shows the title "Disk almost full: 8.0 GB free"
- **AND** after the test feeds 60 GB, the page has no `[data-testid="disk-space-banner"]`, and the scheduled run's thread gets its instruction exactly once and its reply
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/disk-space.spec.ts -g "low disk pauses a scheduled run and the banner shows in every view"`

### Requirement: The phone gets the disk banner as its first limit line

While the level is low or critical, the desktop SHALL send the banner to the phone as the first line of the `limits` list, before the provider limit lines, with the banner's title and detail. The tone SHALL be warning at the low level and error at the critical level. At the normal level the list SHALL hold no disk line. The protocol version SHALL NOT change.

#### Scenario: The disk line goes to the phone first and clears

- **WHEN** a subscribed phone view's state has a refused status for provider `anthropic` and the disk level low at 40 GB, then the level turns critical at 8 GB, then normal
- **THEN** the snapshot's `limits` holds first the warning line "Low disk space: 40 GB free" / "Scheduled runs, reviewers and babysitters wait until 52 GB is free." and then the "Claude limit reached" line
- **AND** the phone then gets a change whose first line is the error line "Disk almost full: 8.0 GB free" / "Running threads were stopped. Nothing new starts until 12 GB is free. Free up space on your Mac.", and then a change whose `limits` holds only the "Claude limit reached" line
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-view.spec.ts -g "the disk line goes to the phone first and clears"`

### Requirement: The disk pause is configured in Settings

The "Agent turns" Settings page SHALL show a "Disk space" group with the switch "Pause when disk space is low" and the numbers "Low disk space below" and "Disk almost full below", in whole GB from 1 to 10000, with the second lower than the first. Defaults SHALL be on, 50 and 10, also for saved settings without them. A bad value SHALL NOT be saved, and the page SHALL say why. The values SHALL survive a restart.

#### Scenario: The disk settings default, refuse a bad value and survive a restart

- **WHEN** the app starts with a new profile and the user opens Settings, then "Agent turns"
- **THEN** "Pause when disk space is low" is on, "Low disk space below" reads 50 and "Disk almost full below" reads 10
- **AND** after the user enters 60 in "Disk almost full below", the page shows "Disk almost full below must be lower than Low disk space below", and after the user enters 0 in "Low disk space below", the page shows "Low disk space below must be a whole number of GB from 1 to 10000"
- **AND** after the user enters 80 in "Low disk space below" and 20 in "Disk almost full below" and turns "Pause when disk space is low" off, and the app restarts with the same profile, the switch is off and the numbers read 80 and 20
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/disk-space.spec.ts -g "the disk settings default, refuse a bad value and survive a restart"`

#### Scenario: Saved turn settings without the disk fields load with the disk pause on

- **WHEN** the app decodes saved UI state whose turn settings are only `cap: 3`
- **THEN** the turn settings are the defaults with `cap` 3, `diskPauseEnabled` true, `diskLowGb` 50 and `diskCriticalGb` 10
- **AND** saved turn settings with `diskPauseEnabled` false, `diskLowGb` 80 and `diskCriticalGb` 20 decode with those values
- **AND** saved turn settings with `diskLowGb` 0, 10001 or 2.5 are refused, and saved turn settings with `diskLowGb` 50 and `diskCriticalGb` 50 are refused
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/disk-space.spec.ts -g "saved turn settings without the disk fields load with the disk pause on"`
