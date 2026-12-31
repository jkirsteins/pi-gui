---
id: TASK-473.37
title: >-
  A reply started by an extension right after a user's /tree switch can lose its
  first words on screen
status: To Do
assignee: []
created_date: '2026-12-30T11:00:04Z'
labels:
  - desktop
  - transcript
  - extensions
  - bug
dependencies: []
parent_task_id: TASK-473
priority: low
type: bug
ordinal: 777000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: found in the review of TASK-473.35 (PR #324, epic TASK-473). When the user switches with /tree and an extension reacts by sending a message to the model at once: the reply's first words arrive, then the app reloads the thread from saved messages only, and those first words vanish from the screen (for example "second" instead of "first second"). pi still has the full reply. A later full reload probably shows it whole (not tested). Seen only in a temporary test of the driver code, not in the running app. From reading the code, jk has the same reload step, so PR #324 does not cause it. No extension in use is known to do this. Breaks the epic's rule that the screen shows what pi has (P4).
Scope: on a user's /tree switch, send the new branch at the moment of the switch (likely reusing the helper from PR #324) and skip the later reload, so a reply that starts during the switch keeps all its words. Test with a small extension that replies on the switch. Related: TASK-473.35, TASK-473.36.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With an extension that sends a message on a user's /tree switch, the reply shows whole on screen
- [ ] #2 A test with such an extension fails before the fix
<!-- AC:END -->
