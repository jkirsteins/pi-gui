---
id: TASK-554
title: >-
  macOS process guard: a coalition missing from the kernel's list is not treated
  as empty
status: To Do
assignee: []
created_date: '2026-12-30T02:14:38Z'
labels:
  - desktop
  - runtime
  - macos
dependencies:
  - TASK-399
priority: low
type: bug
ordinal: 771000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: review NOTE on PR #313 (TASK-399, macOS process containment), 2026-12-30. The watchdog `apps/desktop/resources/process-guard.c` (around line 174) reads the kernel's coalition list (`proc_listcoalitions`) to get each coalition's task count, so a process that forks and exits during the pid snapshot cannot escape cleanup. In published XNU, `proc_listcoalitions` sizes its internal buffer and fills it in two separate calls to `coalitions_get_list`. If coalitions appear in between, a tail entry can be left out even when the caller's buffer is large enough. The helper then treats a target absent from the list as having no extra tasks, and falls back to the older one-empty-pass check. A leak needs this race and the fork-during-snapshot race at once. The reviewer did not reproduce it.

The user wants leaks eliminated, not reduced (TASK-399). Possible fixes, to be proven in a spike: treat a missing target as unknown and pass again, or re-read the list until it is stable.

Related tasks: TASK-399.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A target coalition missing from the kernel's coalition list is never counted as empty; the cleanup passes again instead
<!-- AC:END -->
