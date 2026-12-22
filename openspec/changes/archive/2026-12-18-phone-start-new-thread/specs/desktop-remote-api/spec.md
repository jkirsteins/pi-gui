## MODIFIED Requirements

### Requirement: The snapshot lists projects and threads with the MVP fields

The projection SHALL come from `buildThreadSidebarModel(state)`. Each `recencyOrder` thread SHALL become a `ThreadSummary` (id `<workspaceId>:<sessionId>`, folder, title, stage, backlog task, status, `needs_you`). Projects SHALL be the folders in order while their JSON fits 16384 bytes, with `offers_worktree` (git), `offers_task_kind` (`showsTaskKindChoice` for a worktree) and `icon` (stored icon version). Nothing else SHALL be projected, except the task fields.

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
- **THEN** the JSON of the projects is at most 16384 bytes, they are the first workspaces in sidebar order, every listed thread's project is listed, and the snapshot message is at most 65519 bytes as UTF-8 JSON
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "the projection lists projects and threads with the mvp fields"`

## ADDED Requirements

### Requirement: The phone starts a thread through the desktop's New thread path

Main SHALL check each `start_thread` with a validator in `request-validation.ts` and answer each whose id has 1 to 128 characters with one `command_result`. A valid start SHALL build its input with `newThreadStartInput`, as the desktop New thread screen does, start the thread and answer `ok` true with its id as `thread`. A start the window would refuse, an invalid shape and a failed start SHALL answer `ok` false with the desktop's error and start nothing.

#### Scenario: A valid phone start builds the New thread input and answers with the thread id

- **WHEN** the phone start handler, with a fake host that records each start and returns the session ref `P1:s9`, gets a state where P1 is a git repository that uses OpenSpec with the lifecycle flag registered, whose effective runtime has the enabled default model "anthropic" / "claude-x" and the default thinking level "high", and whose remembered flags are `{ "some-flag": true }`
- **AND** it gets `start_thread` for P1 with environment `worktree`, kind `plan` and text "Build it", then for P1 with environment `local`, kind `spec` and text "Hi"
- **THEN** each gets one `command_result` with its id, `ok` true and `thread` "P1:s9"
- **AND** the fake records, in order, `{ rootWorkspaceId: "P1", environment: "worktree", prompt: "Build it", attachments: [], provider: "anthropic", modelId: "claude-x", thinkingLevel: "high", extensionFlags: { "some-flag": true, [TASK_KIND_FLAG]: "plan" } }` and the same for "Hi" with environment `local` and `extensionFlags` `{ "some-flag": true }`
- **AND** each recorded input equals what `newThreadStartInput` returns for the same project, environment, prompt and choice
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-start.spec.ts -g "a valid phone start builds the new thread input and answers with the thread id"`

#### Scenario: A refused phone start answers with the desktop's error and starts nothing

- **WHEN** the phone start handler gets a state with P1 (git, OpenSpec, lifecycle flag registered), P2 (git, no OpenSpec) and P3 (not git)
- **AND** it gets `start_thread` for the unknown project "nope", for P1 with the texts "" and `"  "`, "/compact" and "!ls", for P3 with environment `worktree`, for P1 with environment `local` and kind `plan`, for P2 with environment `worktree` and kind `plan`, with the environment "cloud", with a number as text, with no project, and one with an id of 129 characters
- **THEN** each one except the last gets one `command_result` with its id, `ok` false, a non-empty `error` and no `thread`, and the errors are "Unknown project", "The message is empty" (twice), "Commands cannot be sent from the phone" (twice), "This project is not a git repository, so it has no worktree", and "Plan is offered only for a worktree thread of an OpenSpec project with the lifecycle on" (twice) for the named cases
- **AND** the one with the 129-character id gets no answer, and the fake records no start
- **WHEN** a valid start for P1 reaches a host whose start rejects with the error "git worktree add failed"
- **THEN** it gets `ok` false with the error "git worktree add failed" and no `thread`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-start.spec.ts -g "a refused phone start answers with the desktop's error and starts nothing"`

### Requirement: A phone start keeps every window where it is

A phone start SHALL create the thread, send its first message and start its auto title like a window start. It SHALL NOT select the thread or set any window's view, project or composer draft. A window with a thread selected SHALL keep it and never jump to the new thread. A window with no thread selected in that project may show the new thread, like any thread that appears there. Once the session exists it SHALL succeed; an earlier failure SHALL remove its worktree.

#### Scenario: A phone start keeps the window where it is and a failed start removes its worktree

- **WHEN** `startThreadFromPhone` runs with a fake workspace host that records every call, for project P1 with environment `local` and prompt "Hi"
- **THEN** it returns the new session's ref, the fake records one session created and one message "Hi" sent to that session
- **AND** the fake records no `setActiveSession` call, and every `refreshState` call it records has no `selectedWorkspaceId`, `selectedSessionId`, `activeView` or `composerDraft`
- **WHEN** it runs again for P1 with environment `local` and prompt "Again" while the fake's `refreshState` rejects with the error "list failed"
- **THEN** it returns the new session's ref and the fake records the message "Again" sent to that session
- **WHEN** it runs for P1 with environment `worktree` and the fake's session creation rejects with the error "session failed"
- **THEN** it rejects with "session failed", the fake records one `destroyWorktree` for the worktree it created, and no message is sent
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-start.spec.ts -g "a phone start keeps the window where it is and a failed start removes its worktree"`

### Requirement: The desktop sends a project's icon in pages

An `image_request` with a `project_icon` source SHALL be answered whether or not a thread is open. When the project's stored icon has the requested version, main SHALL send its bytes in `image_page` pages like other images. Main SHALL send only bytes whose stored icon hashes to the requested version. A PNG icon SHALL go as stored and an SVG icon as a PNG of at most 128 pixels per side. Any other request SHALL get `image_missing`.

#### Scenario: A project's icon is sent in pages and an SVG icon goes as PNG

- **WHEN** the project icon handler gets a state where P1's stored icon is a PNG of 100000 bytes, P2's stored icon is a 64 by 64 SVG of one red square, each named with its version `iconFileVersion(id, storedBytes)` (V1 and V2), and P3 has no icon
- **AND** the phone asks for P1's icon V1 from offset 0 and then from each next offset until it has every byte, with attempt 7 and thread ""
- **THEN** every answer is an `image_page` with thread "", P1's `project_icon` source and attempt 7, the pages join to the stored 100000 bytes, and every answer is at most 65519 bytes as UTF-8 JSON
- **WHEN** the phone asks for P2's icon V2 from offset 0
- **THEN** the joined pages are a PNG image of 64 by 64 pixels whose first pixel is red
- **WHEN** P2's stored icon and the state's version are instead those of an SVG of one red square declaring 30000 by 30000 pixels, and the phone asks for that version from offset 0
- **THEN** within 3 seconds it gets an `image_page` whose joined pages are a PNG image whose longer side is 128 pixels
- **WHEN** the phone asks for P1's icon with the version "old", for P3's icon, for the project "nope", and for P1's icon V1 at offset 100000
- **AND** the state still names V1 but P1's stored icon was replaced by another PNG of 100000 bytes before the read, and the phone asks for V1 from offset 0
- **THEN** each gets `image_missing` with its thread, source, offset and attempt
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-icons.spec.ts -g "a project's icon is sent in pages and an svg icon goes as png"`
