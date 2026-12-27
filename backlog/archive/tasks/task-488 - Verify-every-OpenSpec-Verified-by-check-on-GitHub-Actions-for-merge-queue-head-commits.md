---
id: TASK-488
title: >-
  Verify every OpenSpec Verified-by check on GitHub Actions for merge queue head
  commits
status: To Do
assignee: []
created_date: '2026-12-26T07:01:29Z'
updated_date: '2026-12-26T07:31:21Z'
labels:
  - merge-queue
  - ci
  - lifecycle
dependencies:
  - TASK-143
priority: medium
type: feature
ordinal: 677000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Split out of TASK-143 (local merge queue, OpenSpec change local-merge-queue). TASK-143 now covers only the local queue that relies on the existing CI checks. This follow-up adds a CI job that runs plugins/lifecycle/bin/check-specs.mjs (every "Verified by" command under openspec/specs) on the queue head's up-to-date commit, so the post-merge result is verified remotely instead of on the local machine. See TASK-143's description for the background: Actions enablement on the fork, ci.yml push triggers on jk, Electron checks needing Xvfb or macOS runners, checks needing provider secrets, and timeout effects on queue latency.

Related tasks: TASK-143
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A CI job runs check-specs.mjs on pull requests into jk and its result is a check the merge queue waits for
- [ ] #2 Checks that cannot run remotely are listed with a documented local fallback or rewording
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Not needed: per the user, Verified-by steps will be removed from specs, so nothing should rely on running them remotely. Archived.
<!-- SECTION:NOTES:END -->
