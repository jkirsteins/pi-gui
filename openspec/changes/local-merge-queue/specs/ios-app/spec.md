## ADDED Requirements

### Requirement: The thread list shows the Merge queue section and approved lines, and the thread screen the thread's place

While the core's `merge_queue` has a lane, the thread list SHALL show a "Merge queue" section above the projects: one group per lane (label, activity, and when paused its pause text and Resume) and one row per task (title, step text, Leave queue). A row tap SHALL open its thread. A thread row with `merge_status` SHALL show it on a line under its title. A queued thread SHALL show its place above the composer with Leave queue. The demo data is in design.md.

#### Scenario: The demo's merge queue shows, opens threads, leaves and resumes

- **WHEN** the user taps "Try demo" and the thread list shows
- **THEN** within 10 seconds `merge-queue` exists above the first project header and holds `merge-lane-demo/pi-gui:jk` with the label "demo/pi-gui into jk" and `merge-lane-demo/website:main` with the label "demo/website into main"
- **AND** `merge-row-demo-9` shows "Write the release notes" and "Waiting for CI" above `merge-row-demo-5`, which shows "Waiting for its turn", above `merge-row-demo-1`, which shows "Fixing CI"; `merge-lane-demo/pi-gui:jk-activity` has the label "Active", and `merge-lane-demo/website:main` shows "Paused after 3 ejects in a row" and the button `merge-lane-demo/website:main-resume`
- **AND** in the project list `thread-demo-9-merge-status` has the label "Approved for merge - waiting for CI", `thread-demo-5-merge-status` "Approved for merge - 2 of 2 in queue" and `thread-demo-1-merge-status` "Approved for merge - fixing CI"; the top of `thread-demo-9-merge-status` is at or below the bottom of `thread-demo-9-title`; and `thread-demo-2-merge-status` does not exist
- **AND** after the user taps `merge-row-demo-9`, the thread screen shows `merge-queue-status` with "demo/pi-gui into jk", "Approved for merge - waiting for CI" and "Head", and the button `merge-queue-leave`, above the composer
- **AND** after the user goes back and taps `merge-row-demo-5-leave`, `merge-row-demo-5` and `thread-demo-5-merge-status` no longer exist; after the user taps `merge-lane-demo/website:main-resume`, `merge-lane-demo/website:main` no longer exists
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testMergeQueueShowsOpensLeavesAndResumes`
