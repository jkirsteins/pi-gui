## ADDED Requirements

### Requirement: A finished delay leaves no cancellation callback

The slow-main control SHALL keep a delay's cancellation callback only while that delay is waiting. When a delay ends normally, the control SHALL drop its callback.

#### Scenario: A finished delay leaves no cancellation callback

- **WHEN** a test adds a 300 ms delay to the ping channel and the renderer makes three ping calls
- **AND** all three calls return their normal answer
- **THEN** the ping channel's control in main holds no cancellation callback (`delayResolvers.length` is 0)
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/slow-main-hook.spec.ts -g "a finished delay leaves no cancellation callback"`
