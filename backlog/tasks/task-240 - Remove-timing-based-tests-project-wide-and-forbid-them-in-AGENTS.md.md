---
id: TASK-240
title: Remove timing-based tests project-wide and forbid them in AGENTS.md
status: To Do
assignee: []
created_date: '2026-12-08T09:30:06Z'
updated_date: '2026-12-13T17:16:59Z'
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

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Merged into this task in the 2026-12-13 backlog trim (the merged tasks are archived; their full text follows so nothing is lost):

### TASK-83: Make the "output streams" shell test wait on a gate, not wall-clock time
From the review of PR #8 (OpenSpec change composer-shell-commands). The Electron test "output streams while the command runs" in apps/desktop/tests/core/composer-shell-commands.spec.ts sends `!echo first-line; sleep 5; echo second-line` and needs `first-line` to show within about 4 s while the command still runs. That depends on wall-clock time, which apps/desktop/tests/AGENTS.md warns against. The fix is a command that waits on a gate file the test creates after it has seen `first-line` (for example `echo first-line; while [ ! -f gate ]; do sleep 0.1; done; echo second-line`). The scenario in the spec names the exact command, so the spec scenario has to be reworded first.

Acceptance criteria of TASK-83:
- [ ] #1 The streaming scenario's command waits on a file the test creates, not on a fixed sleep
- [ ] #2 The test asserts first-line is shown and second-line is not before it creates the gate file, then that second-line appears after
- [ ] #3 The test passes with --repeat-each=5 under the core lane's normal worker count

### TASK-43: check-specs stderr-truncation test reliably catches the regression
Review note on PR #1: the test "the whole output of a failing check reaches stderr" in plugins/lifecycle/test/check-specs.test.ts relies on timing (a slow stderr reader). Against the old script that called process.exit right after writing, it failed 12 of 13 runs but passed once, so a reintroduced process.exit could occasionally slip through.

Acceptance criteria of TASK-43:
- [ ] #1 Against a check-specs.mjs that calls process.exit right after writing to stderr, the test fails in 20 of 20 runs
- [ ] #2 Against the current check-specs.mjs, the test passes in 20 of 20 runs

### TASK-107: Desktop tests: make recency-bucket tests immune to a seed-then-render that crosses local midnight
Review note from PR #10 (fix-sidebar-thread-hierarchy). `apps/desktop/tests/core/sidebar-hierarchy.spec.ts:98-105` seeds interaction times as start of the local day plus a few seconds. If a run seeds just before local midnight and the app renders just after, every thread lands in "Last 7 days" and the time-grouping tests fail waiting for "Today". The window is a few seconds. `sidebar-recency.spec.ts` has the same kind of window. Per apps/desktop/tests/AGENTS.md a flake is a bug: give the app a fixed test clock (or make the tests compute the expected bucket from the same "now" the app uses) so the bucket never depends on wall-clock timing.

Acceptance criteria of TASK-107:
- [ ] #1 sidebar-hierarchy and sidebar-recency time-grouping tests pass when seeding happens before local midnight and rendering after it, shown by a run with a controlled clock

### TASK-138: Child completion notice test: pin the 10 s bound from the end of the child's run
Review note from PR #21. The scenario "An idle parent is told and starts a run" says the notice appears within 10 seconds of the child's run ending. The test (apps/desktop/tests/core/child-completion-notice.spec.ts ~line 192) polls up to 15 s counted from releasing the child's reply, so it does not pin the 10 s bound.

Acceptance criteria of TASK-138:
- [ ] #1 The idle-parent test fails if the notice arrives more than 10 s after the child's run ends
<!-- SECTION:NOTES:END -->
