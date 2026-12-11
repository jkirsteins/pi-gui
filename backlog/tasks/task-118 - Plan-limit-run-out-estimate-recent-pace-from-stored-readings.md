---
id: TASK-118
title: 'Plan limit run-out estimate: recent pace from stored readings'
status: Done
assignee: []
created_date: '2026-12-06T18:33:25Z'
updated_date: '2026-12-11T08:02:57Z'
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

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Picked up in OpenSpec change plan-limit-accuracy, together with two related fixes: the popup kept the last 2xx reading after 429s started (headers on non-2xx responses were ignored), and the anthropic-ratelimit-unified-status header was not read.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in PR #84 (OpenSpec change plan-limit-accuracy, merge commit ef80ab41). The driver keeps each provider's plan-limit readings from the last hour in memory. The run-out estimate uses the faster of the average pace since the window started and the recent pace, with a 1-point allowance for rounding. The same change reads plan-limit headers from every response, including 429s. An anthropic-ratelimit-unified-status of rejected, with a representative claim, marks that window 100% used with its reset, so the popup shows "Limit reached". Follow-ups: TASK-318 (show "Requests are being refused" after a 429 that names no limit) and TASK-319 (4 older session-usage driver tests fail with a catalog error).
<!-- SECTION:FINAL_SUMMARY:END -->
