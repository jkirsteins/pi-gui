## Why

The phone thread list should show the "Workflow" tag and the progress line on an epic workflow row, as the desktop sidebar does. The data reaches the phone, but the row hides both on real workflow threads:

- At normal text size, `ThreadRowView` draws the badge only when the row has a stage. A workflow row with no stage gets no tag.
- The progress line sits inside the backlog task control. A workflow row with no backlog task gets no line.

Real workflow threads usually have neither a stage nor a backlog task. The UI test for this already fails on today's code, but no build has run it green: every iOS build on the `jk` tip fails, because `PiUITests/DemoTests+Queue.swift` has Swift 6 main-actor warnings and the build treats them as errors.

## What Changes

- The row draws the tag whenever it has workflow progress, at every text size, whether or not it has a stage.
- The row draws the progress line under the title whenever it has workflow progress, whether or not it has a backlog task.
- A row with a stage and workflow progress keeps both badges side by side.
- A plain row keeps its look and height.
- `QueueScreen` in `PiUITests/DemoTests+Queue.swift` becomes `@MainActor`, so the app and its UI tests build again.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ios-app`: the workflow row requirement says the tag and the line do not depend on a stage or a backlog task, and a plain row adds no badge space at normal text size.

## Impact

- `apps/ios/Pi/Views/ThreadRowView.swift`
- `apps/ios/PiUITests/DemoTests+Pills.swift`
- `apps/ios/PiUITests/DemoTests+Queue.swift` (one attribute)
- No change to the desktop, the protocol, the core or the demo data.
