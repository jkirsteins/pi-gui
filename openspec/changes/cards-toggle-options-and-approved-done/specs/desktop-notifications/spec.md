## ADDED Requirements

### Requirement: The lead notifies only when the user must act

A lead thread SHALL notify for its dialogs (including `ask_user`, the stage approval cards and the Done cards), for its warning and error notices, and for its failed runs. It SHALL NOT notify when a turn simply ends.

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

#### Scenario: A finished task notifies once through its Done card

- **WHEN** a lead thread whose task state is stage monitor, with a fake `gh` first on `PATH` that reports the branch's pull request #21 as MERGED, has its scripted model call `set_stage` with `stage: "done"` and a summary while the app window is hidden, and the Done card appears
- **THEN** the notification log holds exactly one entry for the lead thread, and it contains "PR #21 merged"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "a finished task notifies once through its Done card"`

## REMOVED Requirements

### Requirement: The lead notifies only when the user is expected to act

**Reason**: It named the archive offer card, which this change removes (task-archive). A finished task now notifies through its Done card. The rule moves to "The lead notifies only when the user must act", with the same scenarios and the Done card scenario in place of the archive offer one.

**Migration**: The test "a finished task notifies once through its archive offer" in `apps/desktop/tests/core/quiet-notifications.spec.ts` is replaced by "a finished task notifies once through its Done card". The other four tests keep their names.
