---
id: TASK-431
title: Lifecycle runs each long check as few times as possible
status: To Do
assignee: []
created_date: '2026-12-16T17:20:26Z'
updated_date: '2027-01-01T10:27:46Z'
labels:
  - lifecycle
  - gates
  - cost-optimization
dependencies: []
references:
  - plugins/lifecycle/src/ledger.ts
  - plugins/lifecycle/src/gates.ts
  - plugins/lifecycle/prompts/lead.md
  - plugins/lifecycle/prompts/implementer.md
  - plugins/lifecycle/prompts/babysitter.md
  - plugins/lifecycle/prompts/always.md
  - .github/workflows/ci.yml
priority: high
type: enhancement
ordinal: 537000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user's goal is the fastest possible end-to-end lifecycle. Every run of a long check that can be avoided should be avoided. Today the lifecycle runs the same scenario checks and whole-repo suites many times on the same or barely changed code. Many of these checks are Electron end-to-end runs that take minutes. The user flagged this strongly on 2026-12-16 ("STOP RUNNING SO MANY GODDAMN REDUNDANT CHECKS").

Trigger: TASK-360.9 (phone answer cards, PR #171, worktree task-360-9-answer-78bd0b), review stage. The designer restored the approved spec, so only files under openspec/ changed. The lead then asked the implementer to "commit the restored spec, push, and re-run the 7 scenario checks". The user stopped that. The lead then said the merge gate would run them all again anyway, "because the code changed during review".

Measured in TASK-360.9 (10 distinct scenario checks), from the gate ledger (.pi-gui/bundled-plugins/lifecycle/checks.json) and the session logs:
- End of build: the implementer ran all 10 checks (18 s). 40 s later the pr gate ran all 10 again on the same code (86 s).
- After the base-branch merge: the implementer ran all 10 plus iOS UI tests plus the desktop unit suite (about 225 s). The pr gate then ran all 10 again (80 s).
- Review fix round: the implementer ran its scenario-check loop (298 s), core e2e and a base-branch comparison (about 200 s). amend_contract ran the 4 changed checks (169 s). The monitor gate ran the other 7 (75 s), although the fixes touched 8 desktop TypeScript files and could not affect, for example, the Rust protocol check.
- During build the implementer also ran whole-repo suites: pnpm check (240 s), the full desktop unit suite (108 s), lint, typecheck and core e2e (194 s).
In total the gate ledger holds 31 recorded runs of 10 checks.

Causes, confirmed in plugins/lifecycle on jk:
1. Worker runs do not count. Only gates write to the ledger: recordRun (src/ledger.ts) is called only from runChecks (src/gates.ts). So a gate re-runs what the implementer ran a minute earlier.
2. Any code change re-runs every check. passedOnSameCode (src/ledger.ts) skips a check only when the whole tree outside openspec/ is unchanged. prompts/lead.md says so outright: "After code changes from review fixes, every check runs once more."
3. Prompts ask for extra runs. implementer.md says to run the repository's baseline checks after each scenario. babysitter.md (lines 11 and 23) says to re-run every scenario check after anything it pushes. always.md rule 5 says "run the checks yourself". The lead also asks workers for re-runs on its own initiative.

There is no CI safety net today. CI never runs on pull requests into jk: PR #171 reports no checks, and gh run list is empty. TASK-35 is the task to fix that. So local whole-repo suites are the only regression net, and they must keep running, just not repeatedly. The user decided on 2026-12-16 that suites run once per code version now, and that workers stop running what CI covers once TASK-35 lands (subtask 431.4).

Constraint (from TASK-206): the lifecycle plugin stays generic. It must not hard-code pi-gui's suites, paths or CI job names. A project names its own checks.

Related tasks: TASK-305.1 (added the check ledger), TASK-206 (prove a check in CI instead of a local run), TASK-35 (CI on fork PRs), TASK-367 (Rust and iOS in CI), TASK-423 (lifecycle token cost), TASK-360.9 (where this was measured).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A check, scenario check or whole-repo suite, that passed on some code is never run again on the same code (ignoring openspec/), whichever role or gate ran it first
- [ ] #2 No role or gate runs a check after a change that touched only files under openspec/
- [ ] #3 A before-and-after measurement over the same task flow (build, base merge, one review fix round, merge) reports the number of check runs and total check time
- [ ] #4 A design's scenario checks state their cost, and expensive checks run only with the user's explicit yes on the design approval card
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-17, second measured case: TASK-360.31 (iOS theme, layout and sidebar; PR #176; worktree task-360-31-ios-ap-6467b3). From the session logs; no gate had run yet, because the task was still in design.
- The implementer spent about 5.8 hours on 51 iOS simulator runs between 04:17 and 11:00: 24 `ios.mjs build`, 23 `ios.mjs test`, 18 `ios.mjs layout`. Desktop core e2e and other checks took another 40 minutes. The designer's spikes took 11 minutes.
- One full iOS UI suite run (15 or 16 tests) takes 6 to 8 minutes, plus a build. The implementer ran the full suite again and again.
- Chasing a flaky test outside the task's scenarios: `DemoTests/testComposerSendsSteersQueuesAndStops` (composer, which is TASK-360.32's scope) failed at random. The implementer looped it (`for i in 1 2 3 4`, then `for i in 1 2 3`) several times; it passed in 2 of 4 runs, then 1 of 3.
- One command hung for 60 minutes (3590 s) until the bash timeout. apps/ios/scripts/ios.mjs already notes that xcodebuild sometimes hangs after the test summary. Worker runs have no time limit; gates do (CHECK_TIMEOUT_MS).
- The design itself picked expensive checks: a 4-configuration layout matrix (small and large iPhone, light and dark, large text), value-by-value theme and type-scale checks, and colour pixel checks. The user had to step in ('you have been testing for a straight year'). The lead reworked the design to 4 scenarios: checks 1 to 3 share one simulator run on the default device, plus one existing Rust test.
- iOS checks are not in CI (TASK-367), so every iOS run is local.

2027-01-01: criterion 'After a code change, a gate runs again only the checks whose inputs changed' removed by the user's decision. TASK-431.3 measured it on 161 real tasks (15 Dec to 1 Jan): folder rules would save about 8% of re-run time (about 30 s per task), folder plus test-file rules about 16%, with a risk of silently skipping checks. The user chose not to build it. Revisit if a project often gets fixes in one language while its slow checks are in another.

2027-01-01 status: TASK-431.5 (PR #184), TASK-431.2 (PR #334) and TASK-431.6 (PR #336) merged. TASK-431.3 measured and closed without code. TASK-431.1 replaced by 431.6. TASK-431.4 in discuss, eval first. Bugs filed on the way: TASK-561, TASK-567, TASK-568.
<!-- SECTION:NOTES:END -->
