## ADDED Requirements

### Requirement: The app pushes a thread's pull requests to its extensions

When a thread's session starts and at the end of every run, the app's orchestration extension SHALL ask main for the thread folder's pull requests, waiting at most 2 seconds. When main knows them, it SHALL emit them as `pi-gui:pull-requests` with the thread's session id on pi's event bus, before the run settles. Otherwise it SHALL emit nothing and SHALL not fail the run.

#### Scenario: The orchestration extension pushes the thread's pull requests

- **WHEN** `createOrchestrationRuntimeExtension` is loaded into a fake `pi` that uses pi's `createEventBus`, with a fake bridge whose `pullRequests` returns `[{ url: "https://github.com/acme/widgets/pull/21", repository: "acme/widgets", number: 21, state: "open" }]` after a short delay, and a listener records every `pi-gui:pull-requests` event
- **AND** `session_start` is fired for session id "s", and the test waits; then the `agent_end` handler is called and its promise awaited
- **AND** the same is done with a bridge that returns `undefined`, and with a bridge that rejects
- **THEN** with the first bridge the listener got `{ sessionId: "s", pullRequests: [that record] }` once after `session_start`, and once more before the `agent_end` handler's promise resolved
- **AND** the bridge was called with an abort signal each time
- **AND** with the other two bridges the listener got nothing, and the `agent_end` handler's promise resolved
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/pull-request-push.spec.ts -g "the orchestration extension pushes the thread's pull requests"`

#### Scenario: The merge card in the app shows the pull request the app tracks

- **WHEN** the desktop app opens a task worktree in the monitor stage with summary "Ships it.", the real lifecycle plugin, a scripted model, and a fake `gh` first on `PATH`
- **AND** the fake `gh` answers `gh pr list` with `[{"number":21,"url":"https://github.com/acme/widgets/pull/21","state":"OPEN","isDraft":false}]` and every other call with a ready pull request numbered 21
- **AND** the user starts a lead thread, the test waits until the lead's record from `window.piApp.getState()` has `pullRequests` with that pull request, and the user sends one more message
- **THEN** after the reply to that message, the merge card "PR #21 is ready. Merge it?" shows in its body a link with the text "#21" and the address "https://github.com/acme/widgets/pull/21", and the text "Ships it."
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/merge-card.spec.ts -g "the merge card shows the pull request the app tracks"`
