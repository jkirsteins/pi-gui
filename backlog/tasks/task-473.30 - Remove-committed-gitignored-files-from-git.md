---
id: TASK-473.30
title: Remove committed gitignored files from git
status: Done
assignee: []
created_date: '2026-12-26T23:46:12Z'
updated_date: '2026-12-27T00:08:15Z'
labels:
  - lifecycle
  - bug
dependencies: []
parent_task_id: TASK-473
priority: high
type: bug
ordinal: 696000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: in TASK-473.17 (PR #270) a reviewer committed the gitignored .pi-gui/bundled-plugins/lifecycle/review-log.md with `git add -f`, because its lead's brief told it to commit and push the log. The user decided on 2026-12-27 that this is fixed inside epic TASK-473.
User decisions, in their words: "You will not add any file gates specific to lifecycle. You will simply remove the gitignored files and will make sure no force adding happens." Then: "no force adding tests. Keep force add as is - something that expects approval."
Scope: remove from git every file that is tracked although gitignored, keeping the local copies. PR #270 removes its own copy separately.
Not in scope: any gate or check for lifecycle file names; any new guard, test or rule change for git add -f (force add stays as it is today, an action that expects approval).
Related tasks: TASK-316, TASK-304, TASK-473.17.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 No gitignored file is tracked on jk after this change; local copies are kept
- [ ] #2 No new guard, test, gate or rule about force-adding or lifecycle file names is added
- [ ] #3 lead.md and reviewer.md say next to the review log path: "This file is local to this machine and is never committed or pushed."
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: keep-lifecycle-files-out-of-prs

2026-12-27 user decision: add one instruction line to plugins/lifecycle/prompts/lead.md and reviewer.md, next to the review log path, saying the file is local to this machine and never committed or pushed. Cause: lead.md names the path, always.md rule 6 says commit and push everything, and the file is excluded only via .git/info/exclude, so a lead told its reviewer to commit it. Still no guard, test or gate about force-adding or lifecycle file names.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #271: https://github.com/jkirsteins/pi-gui/pull/271
<!-- SECTION:FINAL_SUMMARY:END -->
