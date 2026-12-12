---
id: TASK-251
title: 'Lag workload: default results folder is wiped by Playwright between runs'
status: Done
assignee: []
created_date: '2026-12-08T17:34:20Z'
updated_date: '2026-12-12T21:59:38Z'
labels:
  - desktop
  - performance
dependencies: []
references:
  - apps/desktop/scripts/lag-probe/workload.ts
  - apps/desktop/playwright.config.ts
parent_task_id: TASK-281
priority: high
type: bug
ordinal: 110
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: `pnpm --dir apps/desktop run perf:lag-workload` (TASK-246, PR #56) writes by default to `apps/desktop/test-results/lag-workload/<timestamp>-<label>/`. That is inside Playwright's outputDir: `apps/desktop/playwright.config.ts` sets no outputDir, so the default `apps/desktop/test-results` applies. Playwright deletes its outputDir at the start of every run (`createRemoveOutputDirsTask` in node_modules/playwright/lib/runner/tasks.js). The workload starts one Playwright run per workload run, so run 2 deletes run 1's folder, and the report is missing runs or fails. Any other e2e or unit test run also wipes saved reports. Every check passes `--out` to a temp folder, so the default was never tested.

Workaround until fixed: always pass `--out <folder outside apps/desktop/test-results>`.

Direction: move the default out of Playwright's outputDir, for example to `apps/desktop/lag-results/` (gitignored) or the user data `lag-probe/` folder. Add a check that runs the CLI without `--out` (with a fake runOnce) and asserts the default folder is outside the Playwright outputDir.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Running perf:lag-workload without --out keeps every run's folder and writes a report with all runs
- [ ] #2 The default results folder is outside every Playwright outputDir, checked by a test
- [ ] #3 Running the unit or e2e suites does not delete earlier workload results
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in PR #75 (2026-12-10): the lag workload's default results folder moved outside Playwright's outputDir, so runs no longer wipe earlier results. The status had been left at To Do after the merge; set to Done by the TASK-281 workflow thread.
<!-- SECTION:FINAL_SUMMARY:END -->
