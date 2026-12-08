---
id: TASK-240
title: Remove timing-based tests project-wide and forbid them in AGENTS.md
status: To Do
assignee: []
created_date: '2026-12-08T09:30:06Z'
labels:
  - tests
  - repo-rules
dependencies: []
priority: medium
type: chore
ordinal: 247000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
User rule (2026-12-07): timing tests are flaky and must not be included anywhere in the project, ever, because they depend on the machine and its load. A test or scenario must not assert that something happens within N ms/s or that the event loop is blocked less than N ms. Speed and responsiveness limits are proven by design instead, for example that work is skipped or bounded (a decoder is never called above a size cap, a scan never decompresses).

Known places (found 2026-12-07 with rg for "within N seconds", maxDelayMs, monitorEventLoopDelay): openspec/specs/child-completion-notice/spec.md, openspec/specs/composer-shell-commands/spec.md, openspec/specs/workspace-icon/spec.md and their tests. The workspace-icon ones are removed by change workspace-icon-detection-gaps (PR #45). Waiting for a UI state with a test-harness timeout is plumbing, not a timing claim; scenarios should not state the timeout as behaviour.

Also add the rule to the root AGENTS.md (Workflow or a testing section) so it is in force for all future work.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Root AGENTS.md states that tests and scenarios must not assert durations or event-loop delays
- [ ] #2 No scenario in openspec/specs states a duration or delay limit as its expected behaviour
- [ ] #3 No test asserts an elapsed time or event-loop delay bound
<!-- AC:END -->
