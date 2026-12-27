## ADDED Requirements

### Requirement: The app shows the raising thread's label on a card and its question

The card bar SHALL show the card view's `from` under the subtask line, with the accessibility identifier `card-from`. A question record SHALL show its item's `from` the same way, with the identifier `question-from-<index>`. Neither SHALL show when `from` is none.

#### Scenario: The simulator app answers a worker's card in its lead and shows the worker's label

- **WHEN** a pi-gui desktop in e2e test mode with phone access on a local relay has a task lead thread "Lead" in a task worktree, with a reviewer R (a child thread whose brief starts "Role: reviewer"), a project tool that asks the choice "Which store?" (Disk, Memory) and logs each answer, and a scripted model that makes R call that tool; and the app on a new simulator pairs with it and opens "Lead"
- **THEN** within 120 seconds the card bar in "Lead" shows `card-heading` "Which store?", `card-from` "Reviewer", "Disk" and "Memory", and the question record of "Which store?" shows `question-from-<its index>` "Reviewer"
- **WHEN** the app taps "Disk" and taps Send
- **THEN** the tool's log holds exactly "Disk", the card bar no longer shows, and the question record of "Which store?" shows the outcome "Disk" and still shows "Reviewer"
- **AND** the XCUITest run exits with code 0
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/production/ios-app.spec.ts -g "the simulator app answers a worker's card in its lead and shows the worker's label"`
