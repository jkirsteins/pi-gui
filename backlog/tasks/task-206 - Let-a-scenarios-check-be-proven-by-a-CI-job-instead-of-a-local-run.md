---
id: TASK-206
title: Let a scenario's check be proven by a CI job instead of a local run
status: To Do
assignee: []
created_date: '2026-12-07T11:29:14Z'
updated_date: '2026-12-29T21:19:52Z'
labels:
  - lifecycle
  - gates
  - ci
dependencies: []
references:
  - plugins/lifecycle/src/gates.ts
  - .github/workflows/ci.yml
  - docs/ci-baseline.md
parent_task_id: TASK-305
priority: medium
type: feature
ordinal: 212000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the lifecycle's build -> pr gate runs every scenario's `Verified by` command on the local machine, one after another. Some checks are whole test suites that a project's CI already runs, often faster and in parallel. Running them locally makes each gate attempt slow and adds load to a machine that already runs many threads (see TASK-187 and TASK-91).

Raised 2026-12-07 while designing OpenSpec change `pi-runtime-process` (TASK-147). That change keeps one scenario whose check is pi-gui's whole desktop core suite (`pnpm --dir apps/desktop run test:e2e:core`), because the change rewires how every thread talks to pi. pi-gui's CI already runs that suite on every pull request (`.github/workflows/ci.yml`, job `desktop-core`, 4 shards on Ubuntu). The user wants that suite proven in CI, not locally.

Constraint from the user: the lifecycle plugin must stay generic. It must not know about pi-gui, its suites, or GitHub job names. A project names its own CI checks in its own scenarios.

Note: CI only runs after a pull request exists, so a CI-proven check cannot be enforced by the build -> pr gate. It has to be enforced at a later gate, on the pull request's check results.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A scenario can name a CI check instead of a local command as its proof, in a form documented in the lifecycle's instructions
- [ ] #2 The build -> pr gate does not run CI-proven checks locally
- [ ] #3 A later gate fails while a named CI check on the pull request has not passed, and names the check and its state
- [ ] #4 A named CI check that does not exist on the pull request fails the gate instead of passing silently
- [ ] #5 The lifecycle plugin contains nothing specific to pi-gui or to one CI provider's job names; the project's scenarios supply the names
- [ ] #6 pi-gui's instructions or ci-baseline doc say when to prove a scenario by its desktop core CI job rather than a local run
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-07: GitHub Actions has never run in jkirsteins/pi-gui (0 workflow runs, Actions enabled; draft PRs #49 and #50 to jk show no checks). The repository's CI has to actually run on pull requests before a scenario can be proven by a CI job here.

2026-12-15: picked up as OpenSpec change `ci-proven-checks`. Using it on pi-gui needs CI to actually run on fork PRs (TASK-35); this task's own checks use recorded PR check results and do not need it.

2026-12-29: attempt stopped in discuss, nothing designed or built. The user dropped CI work from epic TASK-305 for now and wants CI only as a gate that runs after local verification, never instead of a local run. The CI-instead-of-local idea is on hold.

Lifecycle task "CI-proven scenario checks" was dropped: The user dropped CI work from epic TASK-305 for now. They want CI only as a gate that runs after local verification, never instead of a local run, and that already exists (local gates, Fork CI on pull requests to jk, merge queue waiting on required checks). The CI-instead-of-local idea is on hold.
<!-- SECTION:NOTES:END -->
