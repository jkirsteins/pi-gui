# task-disk-space Specification

## Purpose

TBD - created by archiving change task-disk-space. Update Purpose after archive.

## Requirements

### Requirement: New task folders keep a running total

When pi-gui creates a worktree under its worktree folder, it SHALL create the worktree's scratch folder too, and SHALL ask the file system to keep a running total for both, each while it is empty: the worktree before git fills it. On macOS it SHALL do this with `apfs.util -M`; on another system it SHALL mark nothing. The worktree's record SHALL say that totals are kept only when both folders were marked. A folder that cannot be marked SHALL still be created and used. A manager that cannot tell which folders are the app's SHALL mark none and create no scratch folder. A creation that fails SHALL remove the scratch folder it made, when it is empty.

#### Scenario: A new app worktree and its scratch folder keep a running total from the start

- **WHEN** a worktree is created at `<root>/worktrees/repo/sized-1` by a manager whose marking step records each call and the number of entries in the folder at that moment
- **THEN** the step was called for `<root>/worktrees/repo/sized-1` and then for `<root>/scratch/repo/sized-1`, each with 0 entries, the scratch folder exists, and the manager says the worktree keeps totals
- **AND** a second worktree made while the step answers "not kept" is created and does not keep totals
- **AND** a manager without the app's worktree folder calls the step for no folder, creates no scratch folder, and says the worktree keeps no totals
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/worktree-manager.spec.ts -g "a new app worktree and its scratch folder keep a running total from the start"`

#### Scenario: The file system keeps a running total for a folder marked while it is empty

- **WHEN** on macOS an empty folder is marked, a 3 MiB file is written two folders deep, and that subtree is then deleted
- **THEN** marking answers "kept", the total reads 0 before the write, 3,145,728 after it, and 0 after the delete
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/folder-totals.spec.ts -g "the file system keeps a running total for a folder marked while it is empty"`

#### Scenario: Keeping and reading a folder total runs the system tool, on macOS only

- **WHEN** a total is kept and read for `/data/worktrees/p/t` with a tool runner that records its calls, then with a runner that fails, then on a system that is not macOS
- **THEN** the calls are `apfs.util -M /data/worktrees/p/t` and `apfs.util -S /data/worktrees/p/t`, by the tool's full path, and the read gives the number on the tool's "physical size:" line
- **AND** with the failing runner, keeping answers "not kept" and reading gives no number
- **AND** on the other system neither calls the tool
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/folder-totals.spec.ts -g "keeping and reading a folder total runs the system tool, on macOS only"`

#### Scenario: The folder total is read from the tool's physical size line

- **WHEN** the tool's output is "flagged:", "descendants: 20400", "physical size: 81920000", "gen-count: 80715" on four lines; then "physical size: 0"; then an error text; then nothing
- **THEN** the totals are 81920000, 0, none and none
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/folder-totals.spec.ts -g "the folder total is read from the tool's physical size line"`

#### Scenario: A record keeps whether its folders keep a running total

- **WHEN** two worktrees are recorded, the first with totals kept, a new tracker loads the saved file, and the first worktree's owner is then archived
- **THEN** the loaded tracker lists both as live, the first with totals kept and the second without
- **AND** after the archive it lists only the second
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/worktree-tracking.spec.ts -g "a record keeps whether its folders keep a running total, and live lists the worktrees not retired"`

### Requirement: pi-gui reads each open task's disk space in its progress pass

Before each task progress pass, pi-gui SHALL read the total of the worktree and of the scratch folder of every live recorded worktree whose record says totals are kept, and of no other folder. A task's size SHALL be the sum; a scratch folder that cannot be read SHALL count as nothing, and a task whose worktree cannot be read SHALL have no size. pi-gui SHALL publish its state only when a size changes as shown, or a task gains or loses its size.

#### Scenario: A task's size is the sum of its folders, and a change is told once

- **WHEN** the storage owner runs over three tasks: one whose worktree reads 3,000,000,000 and scratch 2,500,000,000 bytes, one whose worktree reads 40,000,000 and whose scratch cannot be read, and one whose worktree cannot be read
- **THEN** the sizes are 5,500,000,000, 40,000,000 and none, six folders were read, and one change was told
- **AND** after the first worktree grows by 400,000 bytes and the owner runs, no change is told
- **AND** after its scratch folder reads 9,000,000,000 the size is 12,000,400,000 and a second change is told
- **AND** after the first task is gone it has no size and a third change is told
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/task-storage-owner.spec.ts -g "a task's size is the sum of its folders, and a change is told once"`

### Requirement: Settings lists the disk space of open tasks

Settings > General SHALL have a group "Disk space of open tasks". It SHALL list every live recorded worktree with a known size, largest first, each with its owner thread's title without the stage tag, its project's folder name and its size. It SHALL show the total of the listed sizes. When live recorded worktrees have no known size, it SHALL show their number as "Tasks not measured". A size SHALL be shown in whole MB below 1 GB, with one decimal below 10 GB, else in whole GB, where 1 GB is 10^9 bytes.

#### Scenario: The storage list has the measured tasks, largest first, the total and the tasks not measured

- **WHEN** the list is built from four tasks of 40,000,000 bytes, no known size, 155,000,000,000 bytes and 5,440,000,000 bytes
- **THEN** it has three tasks with the sizes "155 GB", "5.4 GB" and "40 MB" in that order, each with its title and project, the total "160 GB", and 1 task not measured
- **AND** the list built from no task has no tasks, the total "0 MB" and 0 not measured
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/task-storage-owner.spec.ts -g "the storage list has the measured tasks, largest first, the total and the tasks not measured"`

#### Scenario: A disk size is shown in MB below 1 GB, with one decimal below 10 GB, else in whole GB

- **WHEN** 0, 4,200,000, 420,000,000, 999,999,999, 5,440,000,000, 9,960,000,000 and 38,679,068,000 bytes are shown
- **THEN** the texts are "0 MB", "4 MB", "420 MB", "1.0 GB", "5.4 GB", "10 GB" and "39 GB"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/folder-totals.spec.ts -g "a disk size is shown in MB below 1 GB, with one decimal below 10 GB, else in whole GB"`

#### Scenario: A new task shows its disk space in Settings and, once heavy, on its row

- **WHEN** on macOS, in the desktop app, the user starts a Worktree thread in the project "cleanup-project" and it replies, a 30 MiB file is written into the worktree and a 10 MiB file into its scratch folder, and the progress pass runs
- **THEN** the worktree's saved record says totals are kept, and the scratch folder exists
- **AND** the thread's sidebar row has no `task-progress` element
- **AND** Settings > General shows a row with the thread's title, "cleanup-project" and the size "42 MB", the total "42 MB", and no "Tasks not measured" row
- **AND** after a 64 MiB file in the scratch folder is cloned 80 times and the pass runs again, the row and the total show "5.5 GB", the thread's sidebar row has a `task-progress` element with the text "5.5 GB" and the title "Disk 5.5 GB"
- **AND** after the thread is archived, the worktree and the scratch folder are gone
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/worktree-cleanup.spec.ts -g "a new task shows its disk space in Settings and, once heavy, on its row"`

### Requirement: The phone's thread row shows a heavy task's disk space

The desktop SHALL send `disk_size` in the thread summary of a thread whose task progress carries a disk size, which is the owner thread of a task of 5 GB or more, with the size as its own row shows it, and SHALL leave the field out for every other thread. `disk_size` SHALL be optional in every protocol version: a summary without it SHALL decode to no size, and a peer that does not know the field SHALL decode the summary without it. The shared core SHALL put the line "<size> on disk" on the thread's row, and no line when the desktop sent none. The phone SHALL show that line under the row's title.

#### Scenario: The disk size of a thread summary is optional and needs no new version

- **WHEN** a thread summary without a disk size is written, a summary JSON without the field is read, a summary with the disk size "38 GB" is written and read back, and a reader that knows only the fields of the first protocol version reads that JSON
- **THEN** the first JSON has no `disk_size`, the second read gives no size, the third JSON has `disk_size` "38 GB" and reads back equal, and the old reader reads the summary
- **Verified by:** `cargo test -p pi-remote-protocol --test summary thread_summary_disk_size_is_optional_and_needs_no_new_version`

#### Scenario: The phone gets the disk size of a heavy task and none for the others

- **WHEN** the phone view sends its snapshot for a desktop with three threads: one whose task progress has the disk size "155 GB", one with task progress and no disk size, and one without task progress
- **THEN** the first thread's summary has `disk_size` "155 GB", and the other two summaries have no `disk_size`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-disk-size.spec.ts -g "the phone gets the disk size of a heavy task and none for the others"`

#### Scenario: A row shows the disk size the desktop sends and none otherwise

- **WHEN** the shared core gets a snapshot with thread A, whose summary has `disk_size` "155 GB", and thread B without one
- **THEN** A's row has the disk size line "155 GB on disk" and B's row has none
- **Verified by:** `cargo test -p pi-remote-core --test disk_size a_row_shows_the_disk_size_the_desktop_sends_and_none_otherwise`

#### Scenario: A heavy task shows its disk size under the title

- **WHEN** the phone app is paired with the fake desktop, whose thread "Thread 4" has `disk_size` "38 GB" and whose thread "Thread 5" has none
- **THEN** the row of "Thread 4" has the element `thread-idle-4-disk-size` with the label "38 GB on disk", and its top is not above the bottom of the row's title
- **AND** the row of "Thread 5" has no such element
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/FakeDesktopTests/testAHeavyTaskShowsItsDiskSizeUnderTheTitle`
