## Why

The slow-main IPC test control keeps a cancellation callback for every delayed call in `delayResolvers`. When a delay ends normally, its callback stays in the list until the control is cleared. Long tests that keep the control installed grow the list without bound. Source: TASK-204.12, a review note on PR #47.

## What Changes

- When a delay timer fires, the control removes that delay's callback from `delayResolvers`.
- The list holds only delays that are still waiting. Clearing the control still wakes them.
- Change is only in `apps/desktop/tests/helpers/electron-app.ts` (`wrapMainIpcChannels`) and its core e2e test. No app source changes.

## Capabilities

### New Capabilities

### Modified Capabilities

- `slow-main-test-hook`: a finished delay leaves no cancellation callback behind.

## Impact

Test helpers only. No app behaviour changes.
