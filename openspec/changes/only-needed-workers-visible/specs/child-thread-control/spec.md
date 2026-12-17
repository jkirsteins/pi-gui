## ADDED Requirements

### Requirement: A plugin can have its thread's direct child archived

pi-gui SHALL let an extension ask, with the `pi-gui:archive-child` event, for a direct child of its own thread to be archived: at once if it is idle (`now`, answered through `reply`), or once it has reported (`reported`). pi-gui SHALL ignore a request without the sending thread's own session id, and SHALL NOT archive a thread that is not the sender's direct child. History and the user's selection stay.

#### Scenario: Only a direct child of the sending thread is archived

- **WHEN** thread A's extension bus gets `pi-gui:archive-child` requests with `when: "now"`: one with thread B's session id naming B's idle child, one with A's session id naming B's idle child, and one with A's session id naming A's idle child
- **THEN** only A's child is archived; the first request gets no reply; the second gets `archived: false` with a reason that says only direct child threads can be archived; the third gets `archived: true`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/archive-child-request.spec.ts -g "an archive-child request archives only a direct child of the thread that sent it"`
