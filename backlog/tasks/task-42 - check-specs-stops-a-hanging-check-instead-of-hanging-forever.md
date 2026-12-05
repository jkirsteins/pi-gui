---
id: TASK-42
title: check-specs stops a hanging check instead of hanging forever
status: To Do
assignee: []
created_date: '2026-12-05T18:26:19Z'
labels:
  - lifecycle
  - review-note
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/1
priority: medium
type: enhancement
ordinal: 42000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note on PR #1 (change add-check-specs-command): `plugins/lifecycle/bin/check-specs.mjs` runs each "Verified by" command with no timeout, so a single hanging check hangs the whole run, and in CI the job hangs until the runner's own limit. The build gate in src/gates.ts already gives each check 30 minutes.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A check that runs longer than a fixed limit is stopped and its scenario is reported as failed, saying it timed out
- [ ] #2 Covered by a named test in plugins/lifecycle/test/check-specs.test.ts and a scenario in the spec-checks spec
<!-- AC:END -->
