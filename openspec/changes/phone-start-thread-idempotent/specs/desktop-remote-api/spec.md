## ADDED Requirements

### Requirement: A repeated phone start gets the first start's answer

Main SHALL remember the answer of each phone start that passed its checks and has a version 7 id (`s-` and 22 base64url characters), across phone connections, at most the 100 newest. A remembered id SHALL start nothing and get the first answer, before any other check. A repeat during the first start SHALL wait for it. A failed start SHALL give the repeat the same error. Other ids, and different ids with the same text, SHALL each start.

#### Scenario: A repeated start id starts one thread and every repeat gets its answer

- **GIVEN** each id below written as R(name) is `s-` followed by the name padded at the start with `0` to 22 characters, for example R(repeat-a) is `s-00000000000000repeat-a`
- **WHEN** the phone start handler, with a fake host whose start waits until the test releases it and then returns the session ref `P1:s9`, gets a valid `start_thread` with id R(repeat-a) for P1 with text "Hi"
- **AND** it gets the same `start_thread` with id R(repeat-a) again before the start is released
- **THEN** after the release both get `command_result` R(repeat-a) with `ok` true and `thread` "P1:s9", and the fake records one start
- **WHEN** it gets the `start_thread` with id R(repeat-a) a third time, and then one with id R(repeat-b) and the same project and text
- **THEN** the third gets `command_result` R(repeat-a) with `ok` true and `thread` "P1:s9", R(repeat-b) gets its own `ok` answer, and the fake records two starts
- **WHEN** a host whose start rejects with the error "git worktree add failed" gets a valid `start_thread` with id R(repeat-f) twice
- **THEN** both get `command_result` R(repeat-f) with `ok` false and the error "git worktree add failed", and that fake records one start
- **WHEN** the first host then gets valid starts with the 100 ids R(fill-0) to R(fill-99), then R(fill-0) again, then the failing host gets R(repeat-f) again, then the first host gets R(repeat-a) again
- **THEN** the first fake records 100 more starts for the fill ids and none for the second R(fill-0), the failing fake records a second start for R(repeat-f), and the first fake records one more for R(repeat-a), because the 100 newer ids pushed both answers out
- **WHEN** a fresh fake host gets a valid `start_thread` with id "c1" for P1 with text "First", and a second fresh fake host gets one with id "c1" for P2 with text "Second", as an older phone sends after an app restart
- **THEN** each fake records one start, and each gets its own `ok` answer
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-start.spec.ts -g "a repeated start id starts one thread and every repeat gets its answer"`

#### Scenario: A start repeated on a new phone connection gets the first start's answer

- **WHEN** a `PhoneView` on the fake host of `phone-fake-host.ts`, whose start waits until the test releases it, gets a valid `start_thread` with id `s-0000000000000000view-a` for the project "ws" with text "Hi"
- **AND** that view is disposed, as on a phone disconnect, and a new `PhoneView` on the same host gets the same `start_thread`
- **WHEN** the test releases the start
- **THEN** the host records one start, and the host sent exactly one message: `command_result` `s-0000000000000000view-a` with `ok` true and `thread` "ws:started"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-view.spec.ts -g "a start repeated on a new phone connection gets the first start's answer"`
