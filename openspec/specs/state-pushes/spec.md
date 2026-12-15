# state-pushes Specification

## Purpose

How main delivers app state to each window: batching, changes instead of full copies, catching up after a gap, and what batching must keep.

## Requirements

### Requirement: Main batches state pushes to each window

Main SHALL send each window at most one state push per 50 ms. A state change that comes 50 ms or more after the window's last push SHALL be sent at once. A change that comes sooner SHALL wait until 50 ms after the last push, and only the newest state SHALL be sent then. The newest state SHALL always reach the window.

#### Scenario: A burst of thread events reaches a window as batched pushes

- **WHEN** a window shows thread A of a workspace with threads A and B, a test wraps main's `webContents.send` for that window to log the time of each `pi-gui:state-changed` send, and main gets 60 `sessionUpdated` events for thread B in one burst, with status idle and the titles "Burst 1" to "Burst 60"
- **THEN** thread B's sidebar row shows "Burst 60"
- **AND** the log holds fewer than 60 sends, and each send comes at least 48 ms after the one before it
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/delta-state-pushes.spec.ts -g "a burst of thread events reaches a window as batched pushes"`

### Requirement: A push carries only what changed

After a full push, main SHALL send each window changes against its last push to that window. A change SHALL hold only the top-level values, workspace fields, thread order, threads and keyed-record entries (the model catalog among them) that changed. The window SHALL rebuild a state equal to main's. Every workspace, thread and record entry the change does not name SHALL keep its object.

#### Scenario: A change rebuilds the next state and keeps unchanged objects

- **WHEN** for a state with 3 workspaces, 60 threads, a model catalog per workspace and filled keyed records, the change to each of these next states is computed, passed through `structuredClone` as IPC does, and applied to the first state: one thread's preview, status and `updatedAt` changed; a thread added; a thread removed; two workspaces swapped; a workspace removed; one `sessionUsageBySession` entry added and another removed; `lastError` set; `lastError` removed again; only `revision` raised
- **THEN** each rebuilt state deep-equals its next state
- **AND** in each rebuilt state every workspace, thread and record entry that the case did not change is the same object as in the first state
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/state-delta.spec.ts -g "a change rebuilds the next state and keeps unchanged objects"`

#### Scenario: A change for one thread is small and leaves the model catalog out

- **WHEN** the change is computed for a state with 400 threads and a model catalog, once against the same state with one thread's preview and status changed and the revision raised, and once against the same state with the model catalog of one workspace changed and the revision raised
- **THEN** the first change names only `revision` and that one thread, has no `runtimeByWorkspace` entry, and its JSON is under 1% of the JSON of the full state
- **AND** the second change names only `revision` and the `runtimeByWorkspace` entry of the changed workspace
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/state-delta.spec.ts -g "a change for one thread is small and leaves the model catalog out"`

#### Scenario: While a thread streams, each push is a small part of the state

- **WHEN** a window shows a workspace with 20 threads, a test wraps main's `webContents.send` for that window to log the JSON size and kind of each state push, and thread 1, which is not selected, gets 40 `assistantDelta` events, each followed by a `sessionUpdated` event with status running
- **THEN** thread 1's sidebar row shows it running
- **AND** every logged push is a change, and each is under 10% of the JSON size of the window's full state as `getState()` returns it
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/delta-state-pushes.spec.ts -g "while a thread streams each push is a small part of the state"`

#### Scenario: Two windows with different threads both get correct changes

- **WHEN** window 1 shows thread A and window 2 shows thread B of the same workspace, then thread C is renamed to "Seen in both" and thread B is renamed to "Beta renamed" by `sessionUpdated` events
- **THEN** the sidebars of both windows show "Seen in both" and "Beta renamed"
- **AND** window 1's header still shows thread A's title and window 2's header shows "Beta renamed"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/delta-state-pushes.spec.ts -g "two windows with different threads both get correct changes"`

### Requirement: A window that misses a push catches up

Each push SHALL carry a per-window sequence number, and a change SHALL name the push it applies to. A window that gets a change for another push than its last one SHALL ignore it and ask main for a full push. Main SHALL answer with one full push, unless it already sent a newer one. Main SHALL also send a full push first to a new window and after a renderer crash.

#### Scenario: A window that misses a push catches up with a full push

- **WHEN** a window shows thread A of a workspace with threads A, B and C, a test wraps main's `webContents.send` for that window so that it drops the next state push and logs the kind of each later one, then thread B is renamed to "Missed title" by a `sessionUpdated` event, and 200 ms later thread C is renamed to "After the gap"
- **THEN** the window's sidebar shows "Missed title" and "After the gap"
- **AND** the log shows a change and, after it, a full push
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/delta-state-pushes.spec.ts -g "a window that misses a push catches up with a full push"`

#### Scenario: A window whose renderer crashed gets a full push after it loads again

- **WHEN** a window shows thread A of a workspace with threads A and B, a test wraps main's `webContents.send` for that window to log the kind of each state push, the log is cleared, the test crashes the window's renderer with `webContents.forcefullyCrashRenderer()` and waits until main has seen the window's `render-process-gone` event, and then thread B is renamed to "Renamed after the crash" by a `sessionUpdated` event
- **THEN** with no reload by the test, the window's sidebar shows "Renamed after the crash"
- **AND** the first push in the log is a full push
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/delta-state-pushes.spec.ts -g "a window whose renderer crashed gets a full push after it loads again"`

### Requirement: Batching keeps what the window relies on

While a push waits, a newer state for the window with the same composer draft sync nonce as the waiting push SHALL keep the waiting push's `composerDraftSyncSource`, when the window has not been sent that nonce yet. An extension UI update sent to the window while a push waits SHALL be put into the waiting push, with the update's revision when it is higher, so that the window does not drop the push as older than the update.

#### Scenario: A waiting push keeps the draft sync source and a newer extension UI update

- **WHEN** a push scheduler with a fake clock and an interval of 50 ms sends a full push at 0 ms with nonce 4, then gets at 10 ms a state with revision 10, nonce 5 and source `remote-persist`, at 20 ms a state with revision 11, nonce 5 and source `persist`, and at 30 ms an extension UI update with revision 12 for session `w:s` whose title is "Spinner"
- **THEN** nothing is sent between 0 ms and 49 ms
- **AND** at 50 ms exactly one change is sent, and the state it rebuilds has revision 12, nonce 5, source `remote-persist`, and the UI with title "Spinner" for session `w:s`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/state-push-scheduler.spec.ts -g "a waiting push keeps the draft sync source and a newer extension UI update"`

### Requirement: The window applies changes under its revision guard

The window SHALL apply a change to the state of its last applied push. It SHALL then treat the rebuilt state as it treats a full state: a state with a lower revision than the shown one SHALL NOT replace it, and pending optimistic changes SHALL stay on top of the shown state.

#### Scenario: Changes keep the revision guard and pending optimistic changes

- **WHEN** the window's hydration reducer gets, in this order: a full push with sequence 1 and revision 5; an optimistic change that sets thread A's title to "Pending"; a change with sequence 2 on 1 and revision 7 that sets thread B's preview to "New preview"; an action reply with revision 6 and thread B's old preview; a change with sequence 4 on 3; a change with sequence 3 on 2 and revision 8 that sets thread B's status to running
- **THEN** after the action reply the shown state has revision 7 and thread B's preview "New preview"
- **AND** the change with sequence 4 changes nothing, and after the last change the shown state has revision 8 and thread B running
- **AND** thread A's title shows "Pending" after every step, and every workspace that holds neither A nor B is the same object as after the full push
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/desktop-app-state.spec.ts -g "changes keep the revision guard and pending optimistic changes"`
