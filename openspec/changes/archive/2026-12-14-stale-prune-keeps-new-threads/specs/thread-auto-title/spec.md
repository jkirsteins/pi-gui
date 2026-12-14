## ADDED Requirements

### Requirement: A thread started during a running refresh keeps its generated title

When the desktop app prunes per-session state after a state refresh, it SHALL keep the state of every session the app created after that refresh read its session list. A new thread started with a prompt while a refresh is running SHALL get its generated title.

#### Scenario: A thread started during the held startup refresh gets its generated title

- **WHEN** the desktop app's startup refresh is held after it read its session list
- **AND** a new local thread is started with a prompt, and its pending auto-title exists
- **AND** the startup refresh is then released and the title generator returns "Stale prune title"
- **THEN** the thread header shows "Stale prune title"
- **AND** no sidebar row shows "New thread"
- **Verified by:** `pnpm --dir apps/desktop build && PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/stale-prune-auto-title.spec.ts -g "a thread started during the held startup refresh gets its generated title"`
