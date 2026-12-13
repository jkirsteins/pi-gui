---
id: TASK-38
title: CI runs the check-specs command on every pull request
status: To Do
assignee: []
created_date: '2026-12-05T18:11:15Z'
updated_date: '2026-12-13T17:15:39Z'
labels:
  - lifecycle
  - ci
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/1
priority: medium
type: chore
ordinal: 38000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
`plugins/lifecycle/bin/check-specs.mjs` (OpenSpec change add-check-specs-command, PR #1) runs every "Verified by" check under openspec/specs and exits 1 when any fails. It exists so CI can prove the accepted specs still hold, but that change deliberately did not touch .github/workflows. Until CI runs it, a regression in a spec'd behaviour is only caught when an agent or person happens to run the command.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A CI job runs `node plugins/lifecycle/bin/check-specs.mjs` from the repository root on every pull request
- [ ] #2 The job fails the pull request when the command exits non-zero
- [ ] #3 The job's log shows the per-scenario pass/fail lines
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Context for whoever picks this up: check-specs.mjs imports src/spec.ts directly, so the CI job needs a Node version that strips TypeScript types without flags (verified on Node v26.4.0). Also note that PR #1 got no CI checks at all on its branch, so the existing workflows' triggers may need checking (for example whether they run for pull requests into `jk`).
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:15:39Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-35, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
