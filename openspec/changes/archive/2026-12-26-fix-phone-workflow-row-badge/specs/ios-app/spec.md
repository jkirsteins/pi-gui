## MODIFIED Requirements

### Requirement: A workflow row shows the Workflow tag and its progress line

A row with `workflow_progress` SHALL show a "Workflow" tag (`thread-<id>-workflow`), styled like the stage badge, before the stage badge. It SHALL show the text on a line under the title (`thread-<id>-progress`). The tag and the line SHALL show whether or not the row has a stage or a backlog task. A row without `workflow_progress` SHALL show neither, and a plain row with no stage, no backlog task and no `workflow_progress` SHALL add no badge space. The demo texts are in design.md.

#### Scenario: Workflow rows show the tag and the progress line, other rows do not

- **WHEN** the user taps "Try demo" and the thread list shows at the default text size
- **THEN** `thread-demo-8-stage` and `thread-demo-8-task` do not exist, because demo-8 has no stage and no backlog task
- **AND** within 10 seconds `thread-demo-8-workflow` exists with the label "Workflow", and `thread-demo-8-progress` exists with the label "1 of 2 merged - 1 needs you"
- **AND** the top of `thread-demo-8-progress` is at or below the bottom of `thread-demo-8-title`
- **AND** the tag `thread-demo-8-workflow` is right of the title or below it
- **AND** `thread-demo-12-progress` has the label "0 of 1 merged - 1 running", and `thread-demo-12-workflow` lies left of `thread-demo-12-stage` on the same line
- **AND** neither `thread-demo-1-workflow` nor `thread-demo-1-progress` exists
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testWorkflowRowsShowTheTagAndProgress`

#### Scenario: A workflow row shows the tag and the progress line at accessibility text size

- **WHEN** the user taps "Try demo" with the text size AccessibilityXXXL and scrolls to `thread-demo-8`
- **THEN** within 10 seconds `thread-demo-8-workflow` exists with the label "Workflow", and `thread-demo-8-progress` exists with the label "1 of 2 merged - 1 needs you"
- **AND** the tops of `thread-demo-8-progress` and `thread-demo-8-workflow` are at or below the bottom of `thread-demo-8-title`
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testWorkflowRowShowsTheTagAndProgressAtAccessibilitySize`

#### Scenario: A plain row adds no badge space at the default text size

- **WHEN** the user taps "Try demo" and the thread list shows at the default text size
- **THEN** the row `thread-demo-4` ("Update dependencies", no stage, no backlog task, no workflow progress) has no `thread-demo-4-workflow`, `thread-demo-4-progress` or `thread-demo-4-stage`
- **AND** the row is 44 points high, within 1 point
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testPlainRowAddsNoBadgeSpaceAtNormalSize`
