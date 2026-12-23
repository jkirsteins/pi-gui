## ADDED Requirements

### Requirement: Each thread row carries the sidebar's status mark and stage badge

The core SHALL give each thread row one status mark, first match wins: needs you -> waiting; running -> running; stage "ready" -> ready; failed -> failed; else none. A row with a stage SHALL get a badge: the label "PR" for "pr", else the stage with a capital first letter; the tone done, merged or closed for those stages, else neutral. Stages compare without case.

#### Scenario: Rows get the desktop's mark and badge

- **WHEN** the desktop sends a snapshot with the threads: A needs you and running; B running with stage "ready"; C idle with stage "ready"; D failed with stage "build"; E failed and needs you with stage "done"; F idle with stage "pr"; G idle with stage "Merged"; H idle with stage "closed"; I idle with stage "custom"; J idle with no stage
- **THEN** the marks are A waiting, B running, C ready, D failed, E waiting, and none for F, G, H, I and J
- **AND** the badges are B "Ready" neutral, C "Ready" neutral, D "Build" neutral, E "Done" done, F "PR" neutral, G "Merged" merged, H "Closed" closed, I "Custom" neutral, and no badge for A and J
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core mirror thread_rows_carry_the_sidebar_mark_and_stage_badge`
