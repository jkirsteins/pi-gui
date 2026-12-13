---
id: TASK-221
title: Remove stale comments about archive exemptions left by archive-any-idle-child
status: To Do
assignee: []
created_date: '2026-12-07T13:15:39Z'
updated_date: '2026-12-13T17:23:26Z'
labels: []
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/48
priority: low
type: chore
ordinal: 228000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note from PR #48 (OpenSpec change archive-any-idle-child). That change removed the stoppedByParent exemption and the driver's last-run-outcome check for archive_child_threads. Any idle child can now be archived, whatever its last run outcome. Two source comments still describe the old behaviour:
- apps/desktop/electron/orchestration/app-store-orchestration.ts around line 75: the old stoppedByParent comment now sits above execFileAsync.
- packages/pi-sdk-driver/src/session-supervisor-utils.ts around line 117: says a Stop mark refuses archiving. That is no longer true. Stop marks still feed snapshots and child notices.
Delete or reword both comments so they match the current code.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Neither comment describes a stopped or failed outcome as blocking archive_child_threads
- [ ] #2 No comment mentions stoppedByParent
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:23:26Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
