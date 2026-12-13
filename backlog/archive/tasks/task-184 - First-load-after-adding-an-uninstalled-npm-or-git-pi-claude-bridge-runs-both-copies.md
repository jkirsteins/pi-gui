---
id: TASK-184
title: >-
  First load after adding an uninstalled npm or git pi-claude-bridge runs both
  copies
status: To Do
assignee: []
created_date: '2026-12-06T23:03:34Z'
updated_date: '2026-12-13T17:32:00Z'
labels: []
dependencies:
  - TASK-158
references:
  - https://github.com/jkirsteins/pi-gui/pull/34
priority: low
type: bug
ordinal: 182000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the second review pass of PR #34 (bundle-claude-bridge, TASK-158). pi-gui decides whether to add its bundled pi-claude-bridge by resolving the settings packages with missing sources skipped. If an npm or git pi-claude-bridge is listed in settings but not installed yet, it is missed. On that first load pi installs it, both copies run, and the model list comes back empty once. The next load or reload is correct.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A test lists an npm pi-claude-bridge in settings that is not installed yet, and on the first load only one bridge copy runs and the model list has claude-bridge models
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:32:00Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
