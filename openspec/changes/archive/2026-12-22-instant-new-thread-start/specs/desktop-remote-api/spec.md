## ADDED Requirements

### Requirement: A phone start follows its setup and keeps every window where it is

A phone start SHALL run like a window start, but it SHALL NOT select the thread or change any window's view, project or composer draft. The phone SHALL follow the setup under the thread id of the answer. The thread SHALL be listed as running at once, and its transcript SHALL show the prompt and the setup steps. Once setup ends, the same id SHALL carry the real thread's transcript without a new `subscribe`.

#### Scenario: A phone start answers while pi is held, shows its setup, then gets its reply under the same id

- **WHEN** the desktop app runs with a scripted model that answers "Scripted reply", the window shows the thread "Alpha", and a paired test phone has sent `subscribe` with no thread
- **AND** the test creates the runtime start gate file (`PI_APP_TEST_RUNTIME_START_GATE`), and the phone sends `start_thread` for the project with environment `local`, kind `spec` and text "Say hello"
- **THEN** while the gate file exists, the phone gets a `command_result` with `ok` true and a thread id T, and a state message that lists T with title "New thread" and status `running`
- **AND** after the phone sends `subscribe` for T, while the gate file exists, its transcript for T is a user entry "Say hello" followed by tool entries whose last one has the text "Starting pi" and is streaming
- **WHEN** the test removes the gate file
- **THEN** without another `subscribe`, the phone gets transcript changes for T until T's transcript has an assistant entry "Scripted reply", and T is listed with status `idle`
- **AND** at each of these points the window shows "Alpha" in its header and has the same selected session id as before the start
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remote-api.spec.ts -g "a phone start answers while pi is held, shows its setup, then gets its reply under the same id"`

### Requirement: A failed setup shows on the phone

The phone view SHALL list each starting thread under its start id, with its project, the title "New thread", and the status `running` while setup runs or `failed` after a step failed. A phone subscribed to a starting thread SHALL get as its transcript a user entry with the prompt, then one tool entry per setup step in the order the steps started. A running step SHALL be streaming. A failed step SHALL have `tool.failed` true and a text that contains the error.

#### Scenario: A starting thread whose worktree step failed is listed as failed with the error in its transcript

- **WHEN** a phone view with a fake host is subscribed to the id of a starting thread of project P1 with the prompt "Hi", whose step "Checking extension flags" is done and whose step "Creating worktree" failed with the error "worktree add failed"
- **THEN** its thread list has that id with `project_id` P1, title "New thread" and status `failed`
- **AND** its transcript is a user entry "Hi", a tool entry "Checking extension flags" with `tool.failed` false, and a tool entry whose text starts with "Creating worktree" and contains "worktree add failed", with `tool.failed` true, and no entry is streaming
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-view.spec.ts -g "a starting thread whose worktree step failed is listed as failed with the error in its transcript"`

## MODIFIED Requirements

### Requirement: The phone starts a thread through the desktop's New thread path

Main SHALL check each `start_thread` in `request-validation.ts` and answer each whose id has 1 to 128 characters with one `command_result`. A valid start SHALL build its input with `newThreadStartInput`, register the thread, and answer `ok` true with its id as `thread` before setup runs. A refused start, an invalid shape and a start main cannot register SHALL answer `ok` false with the error and start nothing. A later setup failure SHALL show in the thread.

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
- **WHEN** a valid start for P1 reaches a host whose start rejects with the error "Unknown workspace: P1"
- **THEN** it gets `ok` false with the error "Unknown workspace: P1" and no `thread`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-start.spec.ts -g "a refused phone start answers with the desktop's error and starts nothing"`

## REMOVED Requirements

### Requirement: A phone start keeps every window where it is

**Reason**: A phone start now answers before setup runs, so `startThreadFromPhone` no longer returns after the session exists, and its failure no longer rejects.

**Migration**: "A phone start follows its setup and keeps every window where it is" keeps the rule that no window is selected or changed. The `thread-setup` requirement "Setup ends cleanly whichever step fails" covers the worktree rollback and a failed "Opening thread" refresh.
