## MODIFIED Requirements

### Requirement: One request produces at most one notice, also across restarts

The app SHALL remember across restarts which parent requests still owe a notice. A notice already delivered SHALL NOT be delivered again after a restart. A run that was still going when the app quit SHALL be reported after the next start with status `interrupted`, unless its thread is in a paused tree or shows a card again: then it is reported when its continued run, or the run the card's answer starts, ends.

#### Scenario: A notice is not sent again after a restart

- **WHEN** a parent has received the notice for a child's run, and the app is quit and started again with the same data
- **THEN** 5 seconds after the restart the parent's transcript still holds exactly one notice
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:child-completion-notice --grep "a notice is not sent again after a restart"`

#### Scenario: A run cut off by quitting is reported after restart

- **WHEN** a child's run, started by `create_child_thread`, is waiting on a model server that never answers, and the app is quit and started again with the same data
- **THEN** after the restart the parent receives exactly one notice and it contains `Status: interrupted`
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:child-completion-notice --grep "a worker run cut off by quitting is reported after restart"`

#### Scenario: A child that shows a card again is reported when the answer's run ends

- **WHEN** the orchestration owner runs over a fake host after a launch, where the parent P owes notices for children C and D, neither runs, D shows a card again and C does not, and the interrupted runs are reported with D left out
- **THEN** P gets exactly one notice, for C, with status `interrupted`
- **AND** after D's session is reported running and then idle with the reply "D done 4Q", and the notices have settled, P has got exactly one notice for D, with status `completed` and "D done 4Q", and two notices in all
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/restored-card-child-notice.spec.ts -g "a child that shows a card again is reported when the answer's run ends"`
