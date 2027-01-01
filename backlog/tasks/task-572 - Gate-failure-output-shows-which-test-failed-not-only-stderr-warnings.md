---
id: TASK-572
title: Gate failure output shows which test failed, not only stderr warnings
status: To Do
assignee: []
created_date: '2026-12-31T22:19:57Z'
labels:
  - lifecycle
  - gates
dependencies: []
references:
  - plugins/lifecycle/src/gates.ts
  - https://github.com/jkirsteins/pi-gui/pull/339
priority: medium
type: bug
ordinal: 816000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: when a scenario check fails at a stage gate, the lifecycle plugin reports only the last 15 lines of stdout followed by stderr (`tail` in plugins/lifecycle/src/gates.ts). Because stderr comes last, warnings printed there can push the whole test result out of the report.

Seen 2026-12-31 on PR #339 (OpenSpec change mcp-card-only-on-request): the gate into pr failed on `pnpm --dir apps/desktop run test:core:mcp-use-hold apps/desktop/tests/core/phone-mcp-sign-in.spec.ts`. The report held only Node DEP0205 deprecation warnings, with no test name and no error. The failure was intermittent, so which test failed in that gate run is still unknown, and an extra investigation was needed.

The plugin must stay generic: it must not know about one test runner or about pi-gui.

Related: TASK-305.17 (archived) is about keeping a failed check's artifact files. The user dropped it on 2026-12-29. This task covers only the reported text and does not bring that one back. In the case above the artifacts were also gone when they were looked for.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When a failing check writes its result to stdout and more than 15 lines of warnings to stderr, the gate report still shows the end of stdout
- [ ] #2 When a failing check writes its error only to stderr, the gate report still shows that error
- [ ] #3 The report stays bounded in length for a check with very long output
- [ ] #4 The lifecycle plugin contains nothing specific to one test runner or to pi-gui
<!-- AC:END -->
