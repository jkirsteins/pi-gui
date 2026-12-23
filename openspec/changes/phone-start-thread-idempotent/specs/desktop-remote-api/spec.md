## ADDED Requirements

### Requirement: A repeated phone start gets the first start's answer

Main SHALL remember the answer of each phone start that reached `startThread` by its id, across phone connections, at most the 100 newest. A `start_thread` with a remembered id SHALL start nothing and get the first answer, before any other check. A repeat during the first start SHALL wait for it. A failed start SHALL give the repeat the same error. Different ids SHALL each start a thread, even with the same text.

#### Scenario: A repeated start id starts one thread and every repeat gets its answer

- **WHEN** the phone start handler, with a fake host whose start waits until the test releases it and then returns the session ref `P1:s9`, gets a valid `start_thread` with id "repeat-a" for P1 with text "Hi"
- **AND** it gets the same `start_thread` with id "repeat-a" again before the start is released
- **THEN** after the release both get `command_result` "repeat-a" with `ok` true and `thread` "P1:s9", and the fake records one start
- **WHEN** it gets the `start_thread` with id "repeat-a" a third time, and then one with id "repeat-b" and the same project and text
- **THEN** the third gets `command_result` "repeat-a" with `ok` true and `thread` "P1:s9", "repeat-b" gets its own `ok` answer, and the fake records two starts
- **WHEN** a host whose start rejects with the error "git worktree add failed" gets a valid `start_thread` with id "repeat-f" twice
- **THEN** both get `command_result` "repeat-f" with `ok` false and the error "git worktree add failed", and that fake records one start
- **WHEN** the first host then gets valid starts with the 100 ids "fill-0" to "fill-99", then "fill-99" again, then "repeat-a" again
- **THEN** the fake records 100 more starts for the fill ids, none for the second "fill-99", and one more for "repeat-a", whose answer the 100 newer ids pushed out
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-start.spec.ts -g "a repeated start id starts one thread and every repeat gets its answer"`

#### Scenario: A start repeated on a new phone connection gets the first start's answer

- **WHEN** a `PhoneView` on the fake host of `phone-fake-host.ts`, whose start waits until the test releases it, gets a valid `start_thread` with id "view-a" for the project "ws" with text "Hi"
- **AND** that view is disposed, as on a phone disconnect, and a new `PhoneView` on the same host gets the same `start_thread`
- **WHEN** the test releases the start
- **THEN** the host records one start, and the host sent exactly one message: `command_result` "view-a" with `ok` true and `thread` "ws:started"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-view.spec.ts -g "a start repeated on a new phone connection gets the first start's answer"`
