---
id: TASK-529
title: 'Merge queue: CI re-run wording appears on merge-timeout eject messages'
status: To Do
assignee: []
created_date: '2026-12-28T20:03:28Z'
labels:
  - merge-queue
dependencies: []
priority: low
type: bug
ordinal: 740000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in review of PR #294 (task "Merge queue failing checks", change merge-queue-required-checks), as a NOTE.

In apps/desktop/electron/merge-queue/merge-queue-owner.ts (about line 98), ejectMessage adds "or re-run the check when its cause is outside the code" to every eject. That includes a merge that did not happen within 30 minutes. The design meant this wording only for CI ejects (fix `ci`). A lead that gets it after a merge timeout may ask the babysitter for a useless re-run.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Only eject messages with fix ci contain the re-run wording; merge and update ejects do not
<!-- AC:END -->
