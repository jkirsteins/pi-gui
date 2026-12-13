---
id: TASK-117
title: 'Plan limit run-out estimate: historical weekly usage profile'
status: To Do
assignee: []
created_date: '2026-12-06T18:33:25Z'
updated_date: '2026-12-13T17:25:08Z'
labels:
  - usage
  - context-meter
dependencies: []
priority: low
type: enhancement
ordinal: 117000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Follow-up to the OpenSpec change plan-limit-run-out-estimate, which estimates run-out from the average pace since window start.

Idea: copy CodexBar's HistoricalUsagePace (steipete/CodexBar, Sources/CodexBar/HistoricalUsagePace.swift). Store plan-limit readings for about 8 weeks, build a typical cumulative-% curve per week (recency-weighted, tau 3 weeks), shift each past week's curve to today's level, and report a run-out probability plus a median ETA. Blend toward the linear pace until 3 complete weeks exist, and show the probability only from 5 weeks.

Pros: more accurate for regular habits (quiet weekends, work days), and can say "62% chance you run out". Cons: needs weeks of persisted history, about 1000 lines in CodexBar, and pi-gui only sees readings when it makes requests itself.
<!-- SECTION:DESCRIPTION:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:25:08Z

---

Closed in the 2026-12-13 backlog trim: speculative or nice-to-have with no current demand. Restore it when it becomes a priority.

---
<!-- COMMENTS:END -->
