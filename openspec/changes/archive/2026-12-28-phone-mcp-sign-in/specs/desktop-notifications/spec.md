## ADDED Requirements

### Requirement: An MCP server that no run waits for sends no notification

A notice that the thread's MCP card took (pi's "MCP servers need attention" warning, and pi's answer to a reconnect the app asked for) SHALL send no notification and no push, in any thread.

#### Scenario: A signed-out or failed server that nobody waits for sends nothing

- **WHEN** in a project without the lifecycle, with the app window hidden, thread A gets pi's warning that lists server "srv" as needing sign-in and server "down" as failed, then Check again for "down" is started for A and pi answers with an error, and then A shows the warning "Disk almost full 7M"
- **THEN** 5 seconds later the notification log holds exactly one entry for thread A, and it contains "Disk almost full 7M"
- **AND** A's transcript has the MCP card with the rows "srv" and "down"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "a signed-out or failed MCP server that nobody waits for sends nothing"`

### Requirement: A run that waits for an MCP server notifies once

When a run starts to wait for an MCP server that its thread does not already wait for, `ThreadNotifier` SHALL send one notification to the Mac and the phone that names the server. Its target SHALL be the thread whose run waits. The rules for muted threads, viewed threads and the "Needs input or approval" preference SHALL apply. A failed or cancelled sign-in while the run still waits SHALL NOT notify again.

#### Scenario: A run that starts to wait notifies once and names the server

- **WHEN** a `ThreadNotifier` with a recording desktop sink and a recording phone sink gets an `mcpWaitStarted` event with the servers "github" for thread A (no role, `w1:a`), with "github" and "linear" for helper H (a child thread with no role, `w1:h`), with "github" for the lead L of a workflow subtask (`w1:l`), with "github" for a muted worker W, with "github" for thread V that is actively viewed, and, with the "Needs input or approval" preference off, with "github" for A
- **THEN** the desktop sink gets exactly three notifications, for A, H and L in this order, with these threads' titles and the bodies `Waiting for MCP server "github"`, `Waiting for MCP servers "github" and "linear"` and `Waiting for MCP server "github"`
- **AND** the phone sink gets exactly three pushes, with the thread ids `w1:a`, `w1:h` and `w1:l`, the same titles and bodies, and no `quick`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-notifier.spec.ts -g "a run that starts to wait for an MCP server notifies once and names it"`

## MODIFIED Requirements

### Requirement: A thread without a role notifies for failures and dialogs

A thread with no lifecycle role that is not being viewed SHALL send one notification when its run fails, carrying the error message, and one when it opens a dialog (confirm, select, input) or shows a warning or error notice that the MCP card did not take, carrying the dialog title or notice text. A run failure whose run ended on a provider refusal SHALL send no notification of its own; the provider's limit notification covers it.

#### Scenario: A failed run without a role notifies

- **WHEN** in a project without the lifecycle, thread A's run fails with an error while the user has thread B selected
- **THEN** the notification log holds exactly one entry for thread A, and it contains the error message
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "a failed run without a role notifies"`

#### Scenario: A dialog without a role notifies

- **WHEN** in a project without the lifecycle, thread A opens a confirm dialog titled "Needs your approval 4D" while the user has thread B selected
- **THEN** the notification log holds exactly one entry for thread A, and it contains "Needs your approval 4D"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "a dialog without a role notifies"`

### Requirement: The lead notifies only when the user must act

A lead thread SHALL notify for its dialogs (including `ask_user`, the stage approval cards and the Done cards), for its warning and error notices other than those the MCP card took, for a run that starts to wait for an MCP server, and for its failed runs. It SHALL NOT notify when a turn simply ends.

#### Scenario: A lead turn that ends sends nothing

- **WHEN** a lead thread in stage build ends a run with a normal reply while the app window is hidden
- **THEN** 5 seconds after the run ends the notification log holds no entry for the lead thread
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "a lead turn that ends sends nothing"`

#### Scenario: A lead question notifies once

- **WHEN** a lead thread in stage discuss calls `ask_user` with the question "Pick one 2F?" while the app window is hidden
- **THEN** the notification log holds exactly one entry for the lead thread, and it contains "Pick one 2F?"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "a lead question notifies once"`

#### Scenario: A lead error notice notifies

- **WHEN** a lead thread in stage build shows an error notice "Usage limit 5K" while the app window is hidden
- **THEN** the notification log holds exactly one entry for the lead thread, and it contains "Usage limit 5K"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "a lead error notice notifies"`

#### Scenario: A lead failure notifies

- **WHEN** a lead thread in stage build has its run fail with a model error while the app window is hidden
- **THEN** the notification log holds exactly one entry for the lead thread, and it contains the error message
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "a lead failure notifies"`
