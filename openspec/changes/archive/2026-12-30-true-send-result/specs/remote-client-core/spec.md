## ADDED Requirements

### Requirement: Interim put-back of a failed message on the phone

This is interim behaviour. TASK-473.7 removes this requirement and shows the failed message in the transcript instead.

After each answer to a send, and when a thread opens, the phone core SHALL put the open thread's newest failed message back as its draft with the reason as the composer error, if the thread's draft is empty and no queued message is being edited. Otherwise the failed message SHALL stay in the core. The end of the pairing SHALL drop all failed messages.

#### Scenario: A failed message's text comes back and newer text is never replaced

- **WHEN** the phone sends "one" in the open thread T, the composer stays empty, and the desktop answers `ok` false with "No API key"
- **THEN** the composer error is "No API key", and the composer fill and T's draft are "one"
- **WHEN** the phone sends "two" in T, the user types "newer", and "two" fails with "Disk full"
- **THEN** the composer error is "Disk full", T's draft is "newer", and there is no new fill
- **WHEN** the user sends "newer" and the desktop answers `ok` true
- **THEN** the composer fill and T's draft are "two", and the composer error is "Disk full"
- **WHEN** the user sends "two" again, opens thread U, and "two" fails with "No model"
- **THEN** U has no composer error, no new fill and no draft
- **WHEN** the user opens T
- **THEN** T's composer draft is "two" and its error is "No model"
- **AND** separately, a failed message kept for T is gone after the phone unpairs, pairs again and opens T
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core client_drafts a_failed_messages_text_comes_back_and_newer_text_is_never_replaced`
