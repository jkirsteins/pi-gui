## ADDED Requirements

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
