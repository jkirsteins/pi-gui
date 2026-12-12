# slow-main-test-hook Specification

## Purpose

Lets core e2e tests make Electron's main process slow, stuck or failing on purpose, so tests can prove that the app stays responsive and reports progress and errors, without adding any test code to the shipped app.

## Requirements

### Requirement: Tests can delay, hold or fail main's IPC handlers

The core e2e test helpers SHALL let a test pick one IPC channel, several channels or every channel main answers, and for them: add a fixed delay before main's handler runs; hold the call until the test releases it; make the call fail with a given message (after the delay or release); and read how many times each channel was called. Calls on channels the test did not pick SHALL run unchanged. Clearing the control SHALL make every channel run unchanged again.

#### Scenario: A delay on every channel slows every call

- **WHEN** a test adds a 2000 ms delay to every channel and the renderer then calls main's ping and state requests
- **THEN** each call returns its normal answer ("pi desktop ready" for ping, the app state for the state request)
- **AND** each call took at least 2000 ms
- **AND** after the control is cleared, a ping returns its answer and the control records no further delayed call
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/slow-main-hook.spec.ts -g "a delay on every channel slows every call"`

#### Scenario: A held call answers only after release while other calls answer

- **WHEN** a test holds the thread-grouping channel and the renderer requests a grouping change
- **THEN** the test can wait until that channel has been called once
- **AND** a ping on another channel returns while the grouping call is still held
- **AND** main's state keeps the old grouping until the test releases the call, and has the new grouping after it
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/slow-main-hook.spec.ts -g "a held call answers only after release while other calls answer"`

#### Scenario: A failing channel rejects with the given message and runs no work

- **WHEN** a test sets the thread-grouping channel to fail with "forced grouping failure" and the renderer requests a grouping change
- **THEN** the request rejects with a message containing "forced grouping failure"
- **AND** main's state keeps the old grouping
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/slow-main-hook.spec.ts -g "a failing channel rejects with the given message and runs no work"`

### Requirement: The control is not part of the app

The control SHALL be installed only by test helpers through the test runner's access to the Electron main process. No source file of the app (main, preload, renderer or shared contracts) SHALL contain the control or a way to turn it on, so a built or packaged app cannot be slowed by it.

#### Scenario: App sources contain no trace of the control

- **WHEN** every source file under `apps/desktop/electron`, `apps/desktop/src` and `apps/desktop/contracts` is read
- **THEN** none contains the control's global name or a reference to Electron's private handler table `_invokeHandlers`
- **AND** the test helper file does contain the control's global name, so the check cannot pass by looking for the wrong name
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/slow-main-control-isolation.spec.ts -g "app sources contain no trace of the control"`

### Requirement: A finished delay leaves no cancellation callback

The slow-main control SHALL keep a delay's cancellation callback only while that delay is waiting. When a delay ends normally, the control SHALL drop its callback.

#### Scenario: A finished delay leaves no cancellation callback

- **WHEN** a test adds a 300 ms delay to the ping channel and the renderer makes three ping calls
- **AND** all three calls return their normal answer
- **THEN** the ping channel's control in main holds no cancellation callback (`delayResolvers.length` is 0)
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/slow-main-hook.spec.ts -g "a finished delay leaves no cancellation callback"`
