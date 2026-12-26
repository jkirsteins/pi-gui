## ADDED Requirements

### Requirement: A decision entry stands out in the phone transcript

The app SHALL draw a transcript entry of kind `decision` as a decision entry, not as a reply. It SHALL show who decided ("Decided by the lead" or "Decided by the workflow lead"), the type's label, the subtask when there is one, and the What, Why, Cost and Impact lines, on a background of its own.

#### Scenario: A decision entry stands out from replies

- **WHEN** the app runs the demo and the user opens the demo's task lead thread, which holds a decision entry decided by the lead, and then the demo's workflow thread, which holds a decision entry decided by the workflow lead for subtask "TASK-1.2"
- **THEN** the lead thread shows one element `decision-entry` whose text contains "Decided by the lead", "Questions", "What:", "Why:", "Cost:" and "Impact:", and that element is not inside an assistant reply element
- **AND** the workflow thread shows one element `decision-entry` whose text contains "Decided by the workflow lead" and "TASK-1.2"
- **AND** the background color of `decision-entry`, sampled from a screenshot of the element, differs from the background color sampled from the reply element next to it
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testDecisionEntryStandsOut`

### Requirement: The phone sets a thread's decisions and a project's defaults

The thread screen of a task lead or workflow thread SHALL have a Decisions button that opens a sheet with one row per decision type. A row SHALL show the label, the value and a pinned mark, and SHALL offer "Ask me", "Lead decides" and, when pinned, "Use project default". A project header SHALL have a Lead decisions action with one row per type and the choices "Ask me" and "Lead decides". Each pick SHALL go to the desktop, and the sheet SHALL show the desktop's answer.

#### Scenario: The user pins, resets and sets defaults on the phone

- **WHEN** the app runs the demo, the user opens the demo's task lead thread, taps `thread-decisions`, picks "Lead decides" in the row `decision-row-done`, then picks "Use project default" in that row, closes the sheet, opens the project header's Lead decisions sheet from `project-decisions-demo-pi-gui`, picks "Lead decides" in `decision-row-question`, and opens the lead thread's Decisions sheet again
- **THEN** the thread's sheet has eleven rows, and after the first pick `decision-row-done` reads "Lead decides" with the pinned mark
- **AND** after the reset `decision-row-done` reads "Ask me" with no pinned mark
- **AND** the reopened thread sheet shows `decision-row-question` as "Lead decides" with no pinned mark
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testDecisionSettingsPinResetAndDefaults`
