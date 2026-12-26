## Context

`ThreadRowView` (`apps/ios/Pi/Views/ThreadRowView.swift`) draws a thread row. Change `phone-workflow-row-badges` (archived 2026-12-24) added `workflowProgress` to `ThreadRow`, a "Workflow" tag in `badge` and a progress line. Two conditions hide them on real workflow threads:

1. In `body`, at a non-accessibility text size, `badge` is drawn only `if thread.stage != nil`.
2. In `taskControl`, the progress line is inside `if let task = thread.backlogTask`.

Demo row demo-8 ("Run epic TASK-30") has no stage and no backlog task, with `workflow_progress` "1 of 2 merged - 1 needs you". Demo row demo-12 ("Plan the docs site") has stage "build", backlog task "TASK-40" and `workflow_progress` "0 of 1 merged - 1 running". Demo row demo-4 ("Update dependencies") is plain.

## Decisions

1. **The badge condition.** In `body`, the trailing badge is drawn `if !typeSize.isAccessibilitySize, thread.stage != nil || thread.workflowProgress != nil`. The accessibility branch already draws `badge` under the title.
2. **The progress line moves under the title.** A new `headline` view is a `VStack(alignment: .leading, spacing: Theme.Space.xxs)` with `title` and, when `thread.workflowProgress` is set, the progress `Text` (same font, colour, line limit and identifier as today). Both branches of `body` use `headline` where they use `title` today. The progress `Text` is removed from `taskControl`. A plain row's `headline` holds only the title, so its size does not change.
3. **No demo change.** demo-8 already has no stage and no backlog task, so the existing test hits both bugs. The test gains asserts that demo-8 has no stage badge and no task control, so a later demo edit cannot hide the case again.
4. **The UI test build is fixed in scope.** Every iOS build on the tip fails today (see Spikes). The fix is one attribute: `@MainActor` on `private struct QueueScreen` in `PiUITests/DemoTests+Queue.swift`. Without it no scenario check can run.

## Spikes

All in a throwaway worktree at `/tmp/fpwrb-spike` from HEAD `5d08fea5a`.

- `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testWorkflowRowsShowTheTagAndProgress` on the untouched tip: "The app build failed." `build` rejects 11 Swift warnings, all in `QueueScreen` in `DemoTests+Queue.swift`, for example `DemoTests+Queue.swift:20:15: warning: call to main actor-isolated instance method 'tap()' in a synchronous nonisolated context`. `origin/jk` has the same file.
- With only `@MainActor` on `QueueScreen`: the build passes, and the test fails at `DemoTests+Pills.swift:72` (`tag8.waitForExistence`). So the check fails on today's row code.
- A draft `testWorkflowRowShowsTheTagAndProgressAtAccessibilitySize` (AccessibilityXXXL, up to 10 swipes to reach demo-8) fails on today's row code at the `line.waitForExistence` assert: the tag shows, the progress line does not.
- With decisions 1 and 2 applied: the accessibility-size test passes, and `testWorkflowRowsShowTheTagAndProgress` passes. A draft `testPlainRowAddsNoBadgeSpaceAtNormalSize` (demo-4 row height 44 +- 1) passes. The existing `testPlainRowAddsNoBadgeSpaceAtAccessibilitySize` still passes. `pnpm check:ios` finds nothing.

## Review bar

The checks prove, on the simulator at default text size: the tag and the progress line exist on a workflow row with no stage and no backlog task, the line sits under the title, the tag sits right of or under the title, the tag and the stage badge share a line on a row with both, a plain row shows neither and keeps the 44 point height. At AccessibilityXXXL they prove the workflow row shows the tag and the progress line under its title. The existing accessibility-size test keeps proving a plain row ends at its title there.

Left out, as accepted risk: colours, capsule styling and fonts; truncation of long progress texts; real devices and TestFlight builds.

## Risks

- Moving the progress line into the title column makes a workflow row taller by one meta line. The desktop sidebar has the same layout, and the archived spec already asks for the line under the title.
