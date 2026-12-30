---
id: TASK-281.42
title: >-
  Lag workload: measure typing and hover on a copy of the user's real data, with
  no user action
status: In Progress
assignee: []
created_date: '2026-12-15T17:41:46Z'
updated_date: '2026-12-29T21:41:48Z'
labels:
  - desktop
  - performance
  - tooling
dependencies: []
references:
  - TASK-281.39
  - TASK-281.40
  - TASK-281.41
  - apps/desktop/tests/perf/lag-workload.spec.ts
  - apps/desktop/scripts/lag-probe/workload-cli.ts
parent_task_id: TASK-281
priority: high
type: enhancement
ordinal: 487000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user decided on 2026-12-15 that lag measurements must not need them. They do not want to record by hand, and they do not want to restart their app. Until now, every real-use measurement in epic TASK-281 needed a manual recording (TASK-281.39). The next measurements (after TASK-281.40 and TASK-281.41) must run without the user.

What exists: `pnpm --dir apps/desktop run perf:lag-workload` (tests/perf/lag-workload.spec.ts) starts its own Electron with its own user data folder (PI_GUI_LAG_WORKLOAD_USER_DATA). It never touches the user's running pi-gui. It streams scripted replies (no provider cost), switches threads, types in the composer and writes a lag probe recording. The hover probe (TASK-281.39, PR #135) records slow hovers.

The gap: the workload seeds a tiny test state. The lag that TASK-281.39 measured came from the size and shape of the user's real state, which the scripted workload cannot show:
- About 500 orchestration child records (30 MB).
- A 1.3 MB thread catalog.
- Many workspaces and threads.
On the user's real data, slow keydowns had a median of 1.5 s. The scripted workload showed none.

Scope:
1. Add a workload option that seeds the run from a copy of the user's pi data (~/Library/Application Support/pi: ui-state, catalogs, sessions, and whatever else the state needs). The copy goes into a temp folder and is deleted after the run. The user's data is only read, never written.
2. Leave out credentials (auth files, API keys), because the workload streams scripted replies.
3. While at least 2 threads stream, the run types in the composer and hovers over sidebar rows, buttons and timeline items. Then it writes the lag report.
4. One command, no user action, safe to run while the user's pi-gui is open.

Fidelity check: on the commit before 64d05be5 (from before child records were dropped from IPC replies), the run must reproduce the TASK-281.39 finding (slow keydowns with a median over 500 ms). That proves it measures what the user feels.

Out of scope: fixing any cause it finds.

Related tasks: TASK-281.39 (manual real-use measurement), TASK-281.40, TASK-281.41, TASK-252 (option to load the user's extensions and MCP servers), TASK-281.37 (full-size workload bug).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 One command runs the lag workload seeded from a copy of the user's pi data, with no user action, and leaves the user's data folder unchanged, checked by an automated test that compares the source folder before and after
- [ ] #2 The copy contains no credential files, checked by an automated test
- [ ] #3 The run types in the composer and hovers sidebar rows, buttons and timeline items while at least 2 threads stream; with the test-only setting PI_GUI_LAG_WORKLOAD_FREEZE_MS (off by default, inside the workload test only, and named in the report when on) holding the window busy before each burst and hover, the recording holds slow keydown and slow hover records
- [ ] #4 On the commit before 64d05be5 with the user's data, the run shows slow composer keydowns with a median over 500 ms, recorded in this task's notes
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-15: started as Spec task, OpenSpec change lag-workload-real-data.

2026-12-15: criterion #3 reworded with the user's agreement (via the workflow thread). Trial runs by the designer on the user's real data: current jk had 0 of 150 slow keydowns and 2 of 72 slow hovers (272 and 120 ms); the app before 64d05be5 (846d5b2a) had slow composer keydowns with a median of 2.6 to 2.7 s (9 to 29 slow keydowns). A literal check on current code would fail as fixes land, so #3 now uses a forced test-only freeze (PI_GUI_LAG_WORKLOAD_FREEZE_MS=300) to prove the input reaches a busy window and the probe records it; #4 proves the real data reproduces the real lag. Conditions: the freeze setting stays inside the workload test, is off by default, and the report says when it was on.

2026-12-29: the user closed epic TASK-281 now, on the Dec 15 numbers: on a copy of their data, jk had 0 slow composer keydowns out of 150 and 2 slow hovers out of 72 (before commit 64d05be5 the median slow keydown was 2.6 s). This work is no longer wanted. Its lead could not run (its thread still failed on the Claude weekly quota), so the workflow thread closed it. The 4.2 GB data copy in /private/tmp/r40 was kept for this task and is still there.
<!-- SECTION:NOTES:END -->
