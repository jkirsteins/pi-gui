---
id: TASK-434
title: Lifecycle tasks archive finished workers automatically
status: In Progress
assignee: []
created_date: '2026-12-17T09:55:30Z'
updated_date: '2026-12-17T10:24:16Z'
labels: []
dependencies: []
type: enhancement
ordinal: 554000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Finished helper threads (research spikes, feasibility runs) and role workers stay in the sidebar under a task until the whole task is archived at Done, so it is hard to see which workers are still active. Goal: only threads a task still needs stay visible.

Decisions (user, 2026-12-17):
- The app archives a helper thread (child without a Role: brief) as soon as its final report, or its failure/stop notice, has reached the thread that started it. A lead that wants more starts a new helper.
- When the task enters Merge (stage monitor), the app archives the designer and the reviewer. Implementer and PR Babysitter stay until Done.
- If a task goes back to design later, the lead starts a fresh designer (an archived worker frees its role).

Out of scope: child threads outside lifecycle tasks; the explicit-ask rule of the archive_child_threads agent tool; archiving the whole task at Done.

OpenSpec change: auto-archive-finished-workers.

Related tasks: TASK-430 (archived threads cannot receive messages), TASK-428 (agent unarchive tool).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A helper that reports back is archived after its report reaches the parent
- [ ] #2 A helper that fails or is stopped is archived after its notice reaches the parent
- [ ] #3 Entering Merge archives the designer and reviewer; implementer and babysitter stay visible
- [ ] #4 Child threads outside lifecycle tasks are not archived automatically
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-17T10:24:16Z

---

Duplicate of TASK-437 (split into TASK-437.1 and TASK-437.2)

---
<!-- COMMENTS:END -->
