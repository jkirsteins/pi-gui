## MODIFIED Requirements

### Requirement: start_thread starts an independent thread in a new worktree of the project

The system SHALL give agents a tool `start_thread` with a required `title`, a required `prompt` and an optional `process`. In a git project, it SHALL start a thread titled `title` in a new git worktree made from the project's primary checkout at its HEAD, with the project's default model and effort, also when the caller runs in a linked worktree. The new thread SHALL NOT be a child of the caller, SHALL NOT be selected, and SHALL start running at once.

#### Scenario: A git project gets an independent worktree thread

- **WHEN** in the desktop app with a scripted model, a git project has a linked worktree A with one commit that the primary checkout does not have, A holds a thread "Caller 1A", and the user sends a message in "Caller 1A" that the model answers with a `start_thread` call with title "Parser crash 7K" and prompt "Fix the parser crash 7K."
- **THEN** the caller's model request lists the tool `start_thread`, and the tool result has no error and contains the new thread's `<workspaceId>:<sessionId>` id
- **AND** the desktop state has a new session titled "Parser crash 7K" in a new workspace whose `rootWorkspaceId` is the project's, which is neither worktree A nor the primary checkout, and whose HEAD commit is the primary checkout's HEAD commit
- **AND** the new session is not in `orchestrationChildren`, "Caller 1A" is still the selected session, and the sidebar shows a thread row titled "Parser crash 7K"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/start-thread-tool.spec.ts -g "start_thread starts an independent thread in a new worktree of the project"`

#### Scenario: The new thread gets the project's default model and effort

- **WHEN** the agent settings name the default model `scripted-test/scripted` and the default thinking level `high`, both scripted models `scripted` and `other` are reasoning models, a thread "Caller 3M" in a git project is set to model `scripted-test/other` with thinking level `low` (`piApp.setSessionModel`, `piApp.setSessionThinkingLevel`), and "Caller 3M" calls `start_thread` with title "Defaults 3M"
- **THEN** the tool result has no error, and the `config` of the new session titled "Defaults 3M" in the desktop state has provider `scripted-test`, model id `scripted` and thinking level `high`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/start-thread-tool.spec.ts -g "start_thread uses the project's default model and effort, not the caller's"`

## ADDED Requirements

### Requirement: start_thread starts Lifecycle unless asked for Freeform

`start_thread` SHALL take an optional `process`, `lifecycle` or `freeform`, and SHALL have no `kind`. Its description SHALL say to choose `freeform` only when the user asked for it. Without `process`, or with `lifecycle`, the new worktree SHALL NOT be marked Freeform, so the new thread runs Lifecycle where it can run. With `freeform` in a git project, the system SHALL mark the new worktree Freeform before the thread's session starts. Any other value SHALL be refused before anything is created.

#### Scenario: Lifecycle by default, Freeform when asked

- **WHEN** in the desktop app with the built-in lifecycle and a scripted model, a thread in the primary checkout of a git project with a committed `openspec/config.yaml` calls `start_thread` with title "Default 4L" and no `process`, with title "Free 4F" and `process: "freeform"`, and with title "Plan 4P" and `process: "plan"`
- **THEN** the caller's model request lists `start_thread` with a `process` parameter whose description contains "only when the user asked", and no `kind` parameter
- **AND** the first two results have no error; the thread "Default 4L" shows a lifecycle message that contains "role Lead", and its worktree's git folder has no `pi-gui-freeform`; the thread "Free 4F" runs in a new worktree whose git folder holds `pi-gui-freeform`, and its transcript has no lifecycle message
- **AND** the third result's error contains "process must be lifecycle or freeform", and the desktop state has no session titled "Plan 4P" and no new workspace for it
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/start-thread-tool.spec.ts -g "start_thread starts a Lifecycle thread by default and a Freeform thread when asked"`

## REMOVED Requirements

### Requirement: start_thread starts a Spec task unless asked for a Plan

**Reason**: Plan is removed. `start_thread` chooses between Lifecycle and Freeform instead.

**Migration**: Call `start_thread` without `kind`. Pass `process: "freeform"` only when the user asked for a Freeform thread.
