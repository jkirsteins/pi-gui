---
id: TASK-118
title: 'Plan limit run-out estimate: recent pace from stored readings'
status: To Do
assignee: []
created_date: '2026-12-06T18:33:25Z'
labels:
  - usage
  - context-meter
dependencies: []
priority: low
type: enhancement
ordinal: 118000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Follow-up to the OpenSpec change plan-limit-run-out-estimate, which estimates run-out from the average pace since window start.

Idea: record plan-limit readings over time and project from the recent slope (for example the last hour), like Claude-Code-Usage-Monitor (last-hour burn rate) and ccusage (burn rate since session block start) do with token counts. Pros: reacts to a heavy session right away, good for the 5-hour window. Cons: needs stored readings, which only arrive when pi-gui makes requests; percent steps are coarse so the slope is jumpy; usage from other apps between readings is invisible until the next reading.
<!-- SECTION:DESCRIPTION:END -->
