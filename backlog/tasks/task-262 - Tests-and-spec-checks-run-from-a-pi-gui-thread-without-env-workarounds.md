---
id: TASK-262
title: Tests and spec checks run from a pi-gui thread without env workarounds
status: To Do
assignee: []
created_date: '2026-12-09T10:03:24Z'
updated_date: '2026-12-13T17:22:11Z'
labels:
  - testing
  - lifecycle
dependencies: []
priority: medium
type: bug
ordinal: 271000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Since pi runs in a separate runtime process (TASK-147), a pi-gui thread's environment carries PI_GUI_PROCESS_ROLE, PI_GUI_RUNTIME_CONFIG, PI_SESSION_FILE, PI_SESSION_ID and PI_GUI_LAG_PROBE. Child processes started from a thread inherit them. The desktop e2e runner then starts an app whose main process refuses to write the catalog ("may only be written by Electron's main process"), so no workspace loads. pi-sdk-driver tests that start a real PiSdkDriver fail the same way. This hits every lifecycle gate that runs Verified-by commands with the lead's environment (plugins/lifecycle/bin/check-specs.mjs passes process.env through). Found in the change approval-card-requirements-view, whose scenario commands had to be prefixed with `env -u ...` for all five variables as a workaround.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A desktop core e2e test run from inside a pi-gui thread passes without an env -u prefix
- [ ] #2 A pi-sdk-driver test that starts a real PiSdkDriver passes from inside a pi-gui thread without an env -u prefix
- [ ] #3 A lifecycle gate running a Verified-by e2e command from the lead's thread passes when the test passes
- [ ] #4 Existing Verified-by commands that carry the env -u workaround keep working
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Merged into this task in the 2026-12-13 backlog trim (the merged tasks are archived; their full text follows so nothing is lost):

### TASK-319: pi-sdk-driver session-usage tests: 4 older tests fail with "catalog may only be written by Electron's main process"
Found while building the OpenSpec change plan-limit-accuracy (TASK-118, PR #84 on base jk).

Running `pnpm build:shared && node --test packages/pi-sdk-driver/test/session-usage.test.mts` passes the plan-limit tests, but 4 older tests in the same file fail:
- "fresh session reports its context window"
- "completed turn reports..."
- "switching models..."
- "model without declared cache lifetime"

All fail with: "The catalog may only be written by Electron's main process, not inside a runtime process". PR #84 did not touch these tests or the code they cover, so they most likely fail on jk too (not yet confirmed). The PR branch has no CI checks reported, so CI does not catch this.

To do: confirm on jk, find which change added the catalog write guard, and make the tests run outside Electron (for example by injecting or stubbing the catalog) without weakening the guard.
<!-- SECTION:NOTES:END -->
