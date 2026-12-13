---
id: TASK-119
title: 'Plan limit run-out estimate: workweek schedule for weekly limits'
status: To Do
assignee: []
created_date: '2026-12-06T18:33:25Z'
updated_date: '2026-12-13T17:25:16Z'
labels:
  - usage
  - context-meter
dependencies: []
priority: low
type: enhancement
ordinal: 119000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Follow-up to the OpenSpec change plan-limit-run-out-estimate, which estimates run-out from the average pace since window start.

Idea: let the user set active days (and optionally hours) so the weekly window's elapsed time counts only active time. Without this, weekends and nights make the average pace look slower than it is. Reference implementations: TokenEater (AThevon/TokenEater, Shared/Helpers/PacingCalculator.swift activeIntervals / PacingSchedule) and CodexBar (UsagePace.weekly workDays). Applies to the weekly window only, never the 5-hour one. Needs a settings UI.
<!-- SECTION:DESCRIPTION:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:25:16Z

---

Closed in the 2026-12-13 backlog trim: speculative or nice-to-have with no current demand. Restore it when it becomes a priority.

---
<!-- COMMENTS:END -->
