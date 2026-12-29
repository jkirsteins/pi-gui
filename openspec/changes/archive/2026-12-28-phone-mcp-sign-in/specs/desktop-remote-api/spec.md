## ADDED Requirements

### Requirement: The phone gets the open thread's MCP waits

For a session at protocol version 17 or later, the desktop SHALL send the subscribed thread's MCP waits in the snapshot and, when they change, the whole new list in a change, empty once none is left. A session at an older version SHALL get none.

#### Scenario: A phone at version 17 gets the waits, and an older phone does not

- **WHEN** a `PhoneView` with a phone at version 17 is subscribed to thread A, A gets a wait for "srv" in the state `needs-sign-in` with the error "The user denied access", the wait gets the state `sign-in-open` with a link and a redirect address, and then the wait ends
- **THEN** the phone gets changes with `mcp_waits` equal to one wait `needs_sign_in` with that error, one wait `sign_in_open` with that link and redirect address and no error, and an empty list; and a snapshot sent while the wait is open has the same wait
- **AND** the thread's `needs_you` is true while the wait is open
- **WHEN** the same happens with a phone at version 16
- **THEN** no snapshot or change has the key `mcp_waits`, and `needs_you` is the same
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-view.spec.ts -g "a phone from version 17 gets the MCP waits, and an older phone does not"`

### Requirement: The phone acts on an MCP wait

The desktop SHALL accept the `mcp` action for a wait that is open in the named thread, read-only threads included, and SHALL do it like the Mac's card does: sign in (as a phone sign-in), cancel the sign-in, finish the sign-in, check again and skip. For a wait that is gone it SHALL answer "This card is closed." and do nothing.

#### Scenario: Each action reaches the waiting server, and a closed wait refuses

- **WHEN** read-only helper H has the wait m1 for "srv", and the phone sends the `mcp` action for m1 with `sign_in`, `finish_sign_in` with a redirect URL, `cancel_sign_in`, `check_again` and `skip`
- **THEN** the host gets exactly these five actions in order for H and "srv", the second with that URL unchanged, and each command gets one result with `ok` true
- **AND** when the host refuses `finish_sign_in` with a text, the result has `ok` false and that text
- **WHEN** the phone sends `skip` for the unknown wait m2 in H, and for m1 in another thread
- **THEN** both get `ok` false with "This card is closed." and the host gets nothing
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-commands.spec.ts -g "each MCP action reaches the waiting server, and a closed wait refuses"`
