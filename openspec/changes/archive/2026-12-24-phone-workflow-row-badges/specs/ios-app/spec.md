## ADDED Requirements

### Requirement: A workflow row shows the Workflow tag and its progress line

A row with `workflow_progress` SHALL show a "Workflow" tag (`thread-<id>-workflow`), styled like the stage badge, before the stage badge. It SHALL show the text on a line under the title (`thread-<id>-progress`). A row without it SHALL show neither. The demo texts are in design.md.

#### Scenario: Workflow rows show the tag and the progress line, other rows do not

- **WHEN** the user taps "Try demo" and the thread list shows
- **THEN** within 10 seconds `thread-demo-8-workflow` exists with the label "Workflow", and `thread-demo-8-progress` exists with the label "1 of 2 merged - 1 needs you"
- **AND** the top of `thread-demo-8-progress` is at or below the bottom of `thread-demo-8-title`
- **AND** the tag `thread-demo-8-workflow` is right of the title or below it
- **AND** `thread-demo-12-progress` has the label "0 of 1 merged - 1 running", and `thread-demo-12-workflow` lies left of `thread-demo-12-stage` on the same line
- **AND** neither `thread-demo-1-workflow` nor `thread-demo-1-progress` exists
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testWorkflowRowsShowTheTagAndProgress`
