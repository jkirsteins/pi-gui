## MODIFIED Requirements

### Requirement: A thread without a role notifies for failures and dialogs

A thread with no lifecycle role that is not being viewed SHALL send one notification when its run fails, carrying the error message, and one when it opens a dialog (confirm, select, input) or shows a warning or error notice, carrying the dialog title or notice text. A run failure that counts as stopped by a provider refusal SHALL send no notification of its own; the provider's limit notification covers it.

#### Scenario: A failed run without a role notifies

- **WHEN** in a project without the lifecycle, thread A's run fails with an error while the user has thread B selected
- **THEN** the notification log holds exactly one entry for thread A, and it contains the error message
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "a failed run without a role notifies"`

#### Scenario: A dialog without a role notifies

- **WHEN** in a project without the lifecycle, thread A opens a confirm dialog titled "Needs your approval 4D" while the user has thread B selected
- **THEN** the notification log holds exactly one entry for thread A, and it contains "Needs your approval 4D"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:quiet-notifications --grep "a dialog without a role notifies"`
