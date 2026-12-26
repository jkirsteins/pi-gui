## 1. Make the iOS UI tests build

- [x] 1.1 In `apps/ios/PiUITests/DemoTests+Queue.swift`, add `@MainActor` on its own line above `private struct QueueScreen {`. Change nothing else in the file.
- [x] 1.2 Run `node apps/ios/scripts/ios.mjs build`. It must pass with no Swift warning.

## 2. Workflow rows show the tag and the line without a stage or a backlog task

- [x] 2.1 In `apps/ios/PiUITests/DemoTests+Pills.swift`, in `testWorkflowRowsShowTheTagAndProgress`, right after `revealRow("demo-8")`, add `XCTAssertFalse(app.element("thread-demo-8-stage").exists)` and `XCTAssertFalse(app.element("thread-demo-8-task").exists)`. Run the scenario's `Verified by` command and confirm it fails at `tag8.waitForExistence`.
- [x] 2.2 In `apps/ios/Pi/Views/ThreadRowView.swift`, in `ThreadRowView`:
  - Add `private var headline: some View` before `title`: a `VStack(alignment: .leading, spacing: Theme.Space.xxs)` with `title`, then `if let progress = thread.workflowProgress` the progress `Text` moved from `taskControl` (keep its font, colour, `lineLimit(1)` and identifier `thread-<id>-progress`).
  - In `body`, use `headline` instead of `title` in both the accessibility `VStack` and the normal branch.
  - Change `if !typeSize.isAccessibilitySize, thread.stage != nil {` to `if !typeSize.isAccessibilitySize, thread.stage != nil || thread.workflowProgress != nil {`.
  - Remove the progress `Text` block from `taskControl`.
- [x] 2.3 Run the scenario's `Verified by` command. It must pass. Commit with this change folder and push. Open a draft pull request with `--base jk`.

## 3. A workflow row shows the tag and the line at accessibility size

- [x] 3.1 In `apps/ios/PiUITests/DemoTests+Pills.swift`, add `testWorkflowRowShowsTheTagAndProgressAtAccessibilitySize` before `testPlainRowAddsNoBadgeSpaceAtAccessibilitySize`: `launchDemo(arguments: ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"])`, wait for `thread-demo-1-title`, swipe up at most 10 times until `thread-demo-8-title` exists and is hittable, then assert as the scenario says: `thread-demo-8-workflow` and `thread-demo-8-progress` exist within 10 seconds with their labels, and `frame.minY` of each is `>= title.frame.maxY - 1`.
- [x] 3.2 Run the scenario's `Verified by` command. It must pass. (Without the task 2.2 row change it fails at the progress line assert; the spike in design.md shows this.) Commit and push.

## 4. A plain row adds no badge space at the default size

- [x] 4.1 In `apps/ios/PiUITests/DemoTests+Pills.swift`, add `testPlainRowAddsNoBadgeSpaceAtNormalSize` before `testPlainRowAddsNoBadgeSpaceAtAccessibilitySize`: `launchDemo()`, wait for `thread-demo-1-title`, swipe up at most 3 times until `thread-demo-4-title` exists and is hittable, assert `thread-demo-4-workflow`, `thread-demo-4-progress` and `thread-demo-4-stage` do not exist, and `XCTAssertEqual(app.element("thread-demo-4").frame.height, 44, accuracy: 1, "a plain one-line row keeps the minimum row height")`.
- [x] 4.2 Run the scenario's `Verified by` command, then `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testPlainRowAddsNoBadgeSpaceAtAccessibilitySize` and `pnpm check:ios`. All must pass. Commit and push.
