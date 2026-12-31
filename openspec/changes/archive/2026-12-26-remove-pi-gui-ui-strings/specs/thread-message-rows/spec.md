## MODIFIED Requirements

### Requirement: A message pi-gui sends itself names the app as its sender

The epic workflow's messages and the cut-off questions notice SHALL be thread messages whose details record an app sender, and the ids of the thread behind the message when one exists. The row SHALL name the sender "From epic workflow <parent>, subtask <subtask>", "From epic workflow <parent>" or "From the app". Its summary is its first non-blank line.

Why: the sender must come from how the app recorded the message, never from its text.

#### Scenario: A message pi-gui sent names the app as its sender

- **WHEN** the unit test builds the row summary for three messages pi-gui sent: one from epic workflow "TASK-360", subtask "TASK-360.3", with the thread "w1:lead1" behind it and the text "Question: Which DB?" followed by "Question id: q1"; one from epic workflow "TASK-360" with no subtask and the thread "w1:flow1" behind it; and one from pi-gui with no thread behind it
- **THEN** they give the senders "From epic workflow TASK-360, subtask TASK-360.3", "From epic workflow TASK-360" and "From the app"; the first gives the summary "Question: Which DB?" and its body still contains "Question id: q1"; and the sender thread id is "w1:lead1" for the first, "w1:flow1" for the second and absent for the third
- **AND** `readThreadMessageDetails` returns the details of each of the three unchanged
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-message.spec.ts -g "a message pi-gui sent names the app as its sender"`
