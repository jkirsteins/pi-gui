## ADDED Requirements

### Requirement: Selecting a thread while pi starts holds no other window action

When the user selects a thread whose runtime is not ready, main SHALL select the thread and answer at once. Main SHALL load the thread's history outside the window's action queue and push it to the window once the runtime is ready. A history load that ends after a newer selection SHALL NOT change the window's thread and SHALL NOT show its messages.

#### Scenario: A thread selected while pi starts leaves the window free and shows its history once pi is ready

- **WHEN** a saved thread B has one exchange, the app launches with the test start gate holding every runtime process, and B is selected in the sidebar
- **THEN** while the gate file exists, B's thread view shows "Starting pi..." and "Loading history...", and after the Settings shortcut main's state for the window shows the Settings view within 5 seconds
- **AND** after Escape and the removal of the gate file, B's reply shows in the thread view without selecting B again, and main's thread is B
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "selecting a thread while pi starts leaves the window free and loads its history"`

#### Scenario: A late history load does not replace a newer selection

- **WHEN** saved threads B and C each have one exchange, the app launches with the start gate set but its file absent, B is selected and shows its reply, the gate file is created, C is selected and shows "Starting pi...", and B is selected again
- **THEN** main's thread is B within 5 seconds, and B's reply shows
- **AND** after the gate file is removed and C's runtime has loaded C's commands, the header title is "Select B", main's thread is B, C's reply is not in the thread view, and every header title and transcript recorded from the removal until then is B's
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/runtime-process.spec.ts -g "a late history load does not replace a newer selection"`
