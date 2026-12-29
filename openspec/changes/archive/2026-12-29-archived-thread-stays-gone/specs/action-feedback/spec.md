## ADDED Requirements

### Requirement: A thread stays out of every list while its archive runs

From the moment main starts an archive until it ends, no window and no phone SHALL list a thread that the archive has not archived yet, also when the thread's run stops, its card closes, or a phone reconnects. If the archive fails part-way, the threads it already archived SHALL stay archived, and the others SHALL be listed again in every window and on the phone, with the error where the user clicked.

#### Scenario: A thread with an open card stays gone while its archive runs

- **WHEN** two windows list the threads "Keep me" and "Alpha", "Alpha" is the open thread of the first window and its run waits on an approval card, main starts each archive call 2 s late, main's slow archive step is held, and the user clicks the Archive button of the "Alpha" row in the first window and accepts the confirm question; a watcher in each window records on every frame whether an "Alpha" row is outside the Archived group
- **THEN** in the first window the row is gone within 150 ms of the accepted question
- **AND** while the slow step is held, the second window lists no "Alpha" row
- **AND** after the step is released and main's state gives "Alpha" an `archivedAt` time, neither watcher has recorded the row again after it first left
- **AND** the opened Archived group of each window lists an "Alpha" row
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/archive-in-progress.spec.ts -g "a thread with an open card stays gone while its archive runs"`

#### Scenario: The phone does not list a thread whose archive runs

- **WHEN** a phone is subscribed and lists the thread "Alpha" and the thread "Worker" that "Alpha" started, main's slow archive step is held, and the desktop window calls main's archive for "Alpha" (`archiveSession`)
- **THEN** while the step is held, the phone gets a `state_change` that removes both threads
- **AND** after the phone disconnects, connects again and subscribes while the step is still held, its `state_snapshot` has neither thread
- **AND** after the step is released and "Alpha" is archived, no message to the phone has listed either thread again
- **AND** in the state that main returns from that call, both threads have an `archivedAt` time and neither is marked `archivePending`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/archive-in-progress.spec.ts -g "the phone does not list a thread whose archive runs"`

#### Scenario: A failed archive lists the threads that are not archived again

- **WHEN** two windows and a phone list "Alpha" and the thread "Worker" that "Alpha" started, main's slow archive step is held, the archive of "Alpha" itself is set to fail with "forced archive failure", the user archives "Alpha" in the first window, and the step is released after "Alpha" has left both windows and the phone
- **THEN** both windows list "Alpha" outside the Archived group, and the phone gets a `state_change` that lists "Alpha"
- **AND** "Worker" has an `archivedAt` time, and it is not listed outside the Archived group or on the phone
- **AND** the first window shows an alert with "forced archive failure" directly under the "Alpha" row
- **AND** no thread is marked `archivePending` in main's state
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/archive-in-progress.spec.ts -g "a failed archive lists the threads that are not archived again"`
