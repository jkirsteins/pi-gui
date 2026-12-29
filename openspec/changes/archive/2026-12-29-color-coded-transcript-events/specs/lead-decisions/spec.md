## MODIFIED Requirements

### Requirement: A decision entry stands out in the desktop transcript

The desktop SHALL draw a `pi-gui.decision` entry as a decision entry, a box of the kind `decision` (see the transcript-event-boxes capability), not as a plain custom message. Collapsed, it SHALL show who decided ("Decided by the lead" or "Decided by the workflow lead"), the type's label, the subtask when there is one, and what was decided as its preview. Expanded, it SHALL also show the What, Why, Cost and Impact lines. Its background SHALL differ from that of a system note.

#### Scenario: A lead's own decision shows as a decision entry and no card

- **WHEN** in the desktop app the project's default for "Intent and scope" is "Lead decides", and the scripted model of a task lead in the discuss stage calls `ask_user` with the question "Which store?", the options "Disk" and "Memory" and `lead_decisions.understanding` with the choice "Disk", the why "The spec names disk.", the cost "None." and the impact "Data survives a restart.", and the thread also has a plain `lifecycle` custom message
- **THEN** the thread shows no `[data-question-card]` and no dialog, and the tool result the model gets names "Disk"
- **AND** the transcript has one `[data-testid="timeline-decision"]` element with `data-decided-by` "lead" that contains "Decided by the lead", "Intent and scope", "Which store?" and "Disk" and not "The spec names disk.", and after a click on its header it also contains "The spec names disk.", "None." and "Data survives a restart."
- **AND** that element is not a `[data-testid="timeline-custom-message"]`, and its computed background color differs from that of the `lifecycle` message's box
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lead-decisions.spec.ts -g "a lead's own decision shows as a decision entry and no card"`
