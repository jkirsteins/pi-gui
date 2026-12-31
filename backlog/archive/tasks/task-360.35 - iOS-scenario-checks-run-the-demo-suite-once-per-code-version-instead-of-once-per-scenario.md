---
id: TASK-360.35
title: >-
  iOS scenario checks run the demo suite once per code version instead of once
  per scenario
status: To Do
assignee: []
created_date: '2026-12-17T10:37:11Z'
updated_date: '2026-12-17T10:42:52Z'
labels:
  - ios
  - tooling
  - tests
dependencies:
  - TASK-360.26
parent_task_id: TASK-360
priority: high
type: chore
ordinal: 565000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The epic's iOS subtasks spend most of their time on simulator setup, not tests. On 2026-12-17 the developer's Mac had a load average of 512 on 10 CPUs, mostly iOS simulator first-boot work (STExtractionService, installd, Spotlight, widgets, PosterBoard).

Cause, in `apps/ios/scripts/ios.mjs` (`test`, around line 529): every run
- creates a new simulator named `pi-ios-test-<pid>`,
- cold-boots it (`simctl boot` and `bootstatus -b`),
- runs the tests, then shuts it down and deletes it.

A first boot costs minutes of heavy CPU. Every run also rebuilds the app (`build()`) unless `--no-build` is passed. Each iOS scenario's `Verified by` is its own `ios.mjs test --only ...` run (see openspec/specs/ios-app/spec.md), so one lifecycle gate with about 10 iOS scenarios does about 10 builds and 10 cold boots.

The user chose on 2026-12-17 to fix the per-run cost rather than run fewer checks:
- **Reuse one simulator.** Use one dedicated, named simulator per checkout or worktree (or one shared simulator with a lock). Boot it once and keep it booted. Reset only what a test needs (uninstall or reinstall the app, clear its data and keychain) instead of creating and deleting a device. The user's ragetetris project does this with a dedicated "GS iPhone 17" device; see ~/Projects/ragetetris/tools/ios. Several worktrees may run iOS tests at once, so either give each its own simulator or serialize runs on a shared one with a lock. Never share a booted device between two concurrent xcodebuild runs.
- **Build once per commit.** Skip the build when the built products already match the current commit and working tree, so several scenario checks on the same code share one build.
- **Cheap test choice:** the real-desktop end-to-end iOS tests (DesktopE2ETests) should run only for scenarios that need the real desktop. Demo-host tests cover the rest.
- **Proof:** record the time of a full iOS gate run before and after.

Keep every scenario check meaningful: a check must still fail when its behaviour is broken. Do not drop or weaken scenario checks to save time.

Nothing waits on this task, so it delays no other subtask. Later iOS subtasks (TASK-360.32, .33, .34, .11, .28) get faster once it merges. TASK-360.31 is running at the same time and may also touch `ios.mjs` or the UI test support, so merge `jk` in carefully.

Part of TASK-360 (read its "Confirmed decisions" before starting).

Related tasks: TASK-360.8, TASK-360.20, TASK-360.31, TASK-360.32, TASK-360.33
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Every demo-host iOS scenario in the specs uses the same check line, `node apps/ios/scripts/ios.mjs test`, so a lifecycle gate runs the demo suite once per code version instead of once per scenario
- [ ] #2 Real-desktop iOS end-to-end checks (DesktopE2ETests) stay separate and only on scenarios that need the real desktop
- [ ] #3 A deliberately broken demo scenario makes the shared check fail, proven for at least two scenarios
- [ ] #4 The iOS README states the rule for future subtasks, and the time of a full gate run of the iOS scenarios is measured before and after
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Changed by the user on 2026-12-17: no new machinery (no simulator pool, no locks, no build-skip logic). Just stop running unnecessary tests: every demo-host scenario shares one check line, so the gate's existing skip for identical commands runs it once.

Closed without code changes on 2026-12-17. The user decided this is not an implementation task: the fix is better orchestration of iOS checks by the epic workflow (for example, demo-host iOS scenarios share one identical check line, `node apps/ios/scripts/ios.mjs test`, so a gate runs the demo suite once per code version; real-desktop end-to-end checks only where truly needed). No simulator pool, locks or build-skip logic.
<!-- SECTION:NOTES:END -->
