## ADDED Requirements

### Requirement: The phone gets every listed thread, however many rows and projects there are

The projection SHALL hold every unarchived sidebar row. A snapshot message SHALL hold the projects that own a row and, within 32768 bytes, visible needs-you or running rows first, then other visible rows, then hidden rows, listed in recency order. The other rows, the full projects and the order SHALL follow at once in `state_change` messages whose `seq` and `base` equal the snapshot's `seq`. A change too big for one message SHALL be sent the same way.

#### Scenario: Hidden workers do not crowd out an older top-level thread

- **WHEN** a phone view subscribes to a state with project `/p`, its old top-level thread `top`, and a task worktree `/p/wt` (`usesOpenSpec` true) with a lead and 120 newer helper threads linked to the lead in `childThreadLinks`, each titled with 120 characters
- **THEN** the `state_snapshot` itself holds `/p:top`, `/p/wt:lead` and project `/p`
- **AND** after the phone applies every message of the push, it holds all 122 rows in the sidebar's recency order
- **AND** every message is at most 65519 bytes as UTF-8 JSON
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "hidden workers do not crowd out an older top-level thread"`

#### Scenario: Empty projects do not crowd out a project with a thread

- **WHEN** a phone view subscribes to a state with 400 primary workspaces that have no thread, each named with 120 characters, and then workspace `/p` with one thread, last in sidebar order
- **THEN** the `state_snapshot` itself holds project `/p` and its thread
- **AND** after the phone applies every message of the push, its projects are in sidebar order, include `/p`, and their JSON is at most 16384 bytes
- **AND** every message is at most 65519 bytes as UTF-8 JSON
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "empty projects do not crowd out a project with a thread"`

#### Scenario: The first list holds every top-level thread, with needs-you and running threads in the snapshot

- **WHEN** a phone view subscribes to a state with 200 top-level threads titled with 120 four-byte characters, where the oldest has an open select card and the second oldest is running
- **THEN** the `state_snapshot` holds the oldest and the second oldest thread, and its projects and threads are at most 32768 bytes of JSON
- **AND** the messages after the snapshot in the same push are `state_change` messages whose `seq` and `base` equal the snapshot's `seq`
- **AND** after the phone applies every message of the push, it holds all 200 threads in the sidebar's recency order
- **AND** every message is at most 65519 bytes as UTF-8 JSON
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "the first list holds every top-level thread, with needs-you and running threads in the snapshot"`

#### Scenario: A later change keeps every thread when rows grow or many rows come

- **WHEN** a phone view is subscribed to a state with 60 top-level threads titled with 120 four-byte characters and no model
- **AND** a later state gives every thread a model and a thinking level and adds 150 newer top-level threads with the same kind of title
- **THEN** after the phone applies every message of both pushes, it holds all 210 threads in the sidebar's recency order, each with its model
- **AND** the first message of the second push has `seq` one higher than the snapshot's `seq`
- **AND** every message is at most 65519 bytes as UTF-8 JSON
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "a later change keeps every thread when rows grow or many rows come"`

## MODIFIED Requirements

### Requirement: The phone gets a snapshot for every subscribe and numbered changes after it

Main SHALL serve one phone view per phone connection. Every `subscribe` SHALL get a `state_snapshot` built after it; subscribes that come while a push waits share one. Then main SHALL send `state_change` messages with only what changed. Each push's `seq` SHALL be one higher than the last, and a change's `base` SHALL be the `seq` before it; follow-up changes of a snapshot use its `seq` as `seq` and `base`. Pushes SHALL come at most once per 50 ms, none when nothing changed.

#### Scenario: Every subscribe gets a snapshot, and changes are numbered and batched

- **WHEN** a phone view with a fake clock, a fake store and a fake sender gets `subscribe` at 0 ms, the store renames thread B at 10 ms and again at 20 ms, archives thread C at 70 ms, emits a state at 200 ms that changes nothing the projection shows, sends an extension UI update at 260 ms that opens a select card on thread B, and the phone sends `subscribe` again at 400 ms
- **THEN** at 0 ms one `state_snapshot` with `seq` 1 is sent
- **AND** nothing is sent between 1 ms and 49 ms, and at 50 ms one `state_change` with `seq` 2 and `base` 1 is sent whose `threads` holds only thread B with its 20 ms title
- **AND** at 100 ms one `state_change` with `seq` 3 and `base` 2 is sent whose `removed_threads` is thread C's id and which has no `threads`
- **AND** nothing is sent for the state at 200 ms, and at 260 ms one `state_change` with `seq` 4 and `base` 3 is sent whose `threads` holds thread B with `needs_you` true
- **AND** at 400 ms one `state_snapshot` with `seq` 5 is sent that holds thread B's newest title and not thread C
- **WHEN** the phone sends `subscribe` at 410 ms and `subscribe` with thread A's id at 420 ms
- **THEN** nothing is sent between 401 ms and 449 ms, and at 450 ms exactly one `state_snapshot` with `seq` 6 is sent, whose `transcript` is for thread A
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-view.spec.ts -g "every subscribe gets a snapshot and changes are numbered and batched"`

#### Scenario: A paired phone gets the thread list and live numbered changes

- **WHEN** phone access is connected to a local relay, the window's workspace has the threads "[Build] TASK-7: Alpha" and "Beta" and the archived thread "Gamma", and a Rust test phone in interactive mode pairs and sends `subscribe`
- **THEN** the phone decrypts a `state_snapshot` with `seq` 1, one project whose name is the workspace's name, the thread Alpha with title "Alpha", stage "build", backlog task "TASK-7", status "idle" and `needs_you` false, the thread Beta, and no thread Gamma
- **WHEN** a `sessionUpdated` event renames Beta to "Beta renamed"
- **THEN** the phone decrypts a `state_change` whose `base` is the `seq` of the last push it decrypted and whose `threads` holds Beta with the title "Beta renamed"
- **WHEN** the phone sends `subscribe` again
- **THEN** it decrypts a `state_snapshot` with a higher `seq` than every push before it, holding Beta with the title "Beta renamed"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remote-api.spec.ts -g "a paired phone gets the thread list and live numbered changes"`

### Requirement: The snapshot lists projects and threads with the MVP fields

The projection SHALL come from `buildThreadSidebarModel(state)`. Each `recencyOrder` thread SHALL become a `ThreadSummary` (id `<workspaceId>:<sessionId>`, folder, title, stage, backlog task, status, `needs_you`). Projects SHALL be the folders that own a thread, then the others, while their JSON fits 16384 bytes, in sidebar order, with `offers_worktree`, `offers_task_kind` and `icon`. Nothing else SHALL be projected, except the task fields.

#### Scenario: The projection lists projects and threads with the MVP fields

- **WHEN** the projection is built from a state with primary workspaces P1, P2 and P3 in the sidebar order P2, P1, P3, a worktree of P1 with one thread, P3 whose only thread is archived, and threads titled "[Review] TASK-360.5: Remote API", "Plain" and "[Done] TASK-9: Old", one running thread, one failed thread, one archived thread, one thread with an open select card, one thread whose child thread (by `childThreadLinks`) has an open card, a Done thread with an open card, and a workflow whose lead thread has an open approval card
- **AND** P1 is a git repository that uses OpenSpec, its runtime has an enabled extension that registers the task kind flag, and its `iconUrl` is `workspaceIconUrl("P1", "aaa-bbb")`; P2 is a git repository that does not use OpenSpec and has no icon; P3 is not a git repository
- **THEN** the projects are P2, P1 then P3, with their names, and P3 has no listed thread
- **AND** P1 has `offers_worktree` true, `offers_task_kind` true and `icon` "aaa-bbb"; P2 has only `offers_worktree` true; P3 has neither offer and no icon
- **AND** the worktree's thread has P1's id as `project_id`
- **AND** the threads are in the sidebar's recency order, the archived thread is not listed, and "[Review] TASK-360.5: Remote API" has title "Remote API", stage "review" and backlog task "TASK-360.5", "Plain" has neither stage nor backlog task, and the statuses are "running", "failed" and "idle" as in the state
- **AND** for every listed thread `needs_you` equals `threadIndicator(row) === "waiting"` for that thread's row, nested or not, in `buildThreadSidebarModel(state)`
- **AND** `needs_you` is true for the thread with the card, for the parent of the child with the card and for the workflow thread, and false for the Done thread and for the lead thread
- **WHEN** the projection is built from a state with 400 primary workspaces, each named with 120 four-byte characters and holding one thread
- **THEN** the JSON of the projects is at most 16384 bytes, they are the first workspaces in sidebar order, all 400 threads are listed, and every message of the snapshot is at most 65519 bytes as UTF-8 JSON
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "the projection lists projects and threads with the mvp fields"`

### Requirement: Every message to the phone fits the plaintext limit

Every message main hands to the bridge for the phone SHALL be at most 65519 bytes as UTF-8 JSON. Titles SHALL be cut to 120 characters; one snapshot message's projects and threads to 32768 bytes; an entry text over 8192 bytes to a whole character plus ` [trimmed]`; a card heading to 500 characters; options and labels to 200; a card to 16384 bytes, keeping its first options. Pages SHALL shrink to fit; a change that does not fit SHALL go as a snapshot.

#### Scenario: Every message fits the plaintext limit

- **WHEN** a phone view gets a state with 150 threads whose titles are 200 four-byte characters, opens a thread with 60 entries of 20000 bytes each, the open thread's entries are all replaced by 60 new entries of 20000 bytes, and the phone pages back to `start` 0
- **AND** a second phone view gets a state with 150 threads titled "T0" to "T149"
- **AND** a third phone view opens a thread with an open choice whose title's first line, subtask title and 100 options are each 600 four-byte characters, and 60 question records answered with an option, whose option, subtask title and 10 tab labels are each 600 four-byte characters
- **THEN** every listed title of the first view has 120 characters, and the JSON of its snapshot's projects and threads is at most 32768 bytes
- **AND** the second view's snapshot lists all 150 threads in recency order
- **AND** every entry text is its source's first bytes up to 8192, ending on a whole character, followed by ` [trimmed]`
- **AND** the first message sent for the replaced entries is a `state_snapshot`
- **AND** the third view's card has a heading of 500 characters, options of 200 characters that are the first options in order, and JSON of at most 16384 bytes, and every outcome, subtask label and section label of its entries has 200 characters
- **AND** every message each view hands to the sender is at most 65519 bytes as UTF-8 JSON
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "every message fits the plaintext limit"`
