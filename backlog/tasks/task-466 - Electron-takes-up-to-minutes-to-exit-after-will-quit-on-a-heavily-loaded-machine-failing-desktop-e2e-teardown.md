---
id: TASK-466
title: >-
  Electron takes up to minutes to exit after will-quit on a heavily loaded
  machine, failing desktop e2e teardown
status: To Do
assignee: []
created_date: '2026-12-23T21:20:44Z'
updated_date: '2027-01-01T08:08:44Z'
labels: []
dependencies: []
priority: low
type: bug
ordinal: 619000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found while fixing the flaky start_thread delivery check (OpenSpec change fix-start-thread-delivery-race, see its design.md "Scope round 2").

What: under very high machine load (load average 600 to 1000 from other threads), the pi-gui desktop app sometimes takes a long time to exit after `will-quit` in e2e teardown: median 10s, max 174s, 21 of 103 quits over 60s. The harness quit bound is 120s, so tests fail in teardown (for example in apps/desktop/tests/core/start-thread-tool.spec.ts).

Evidence it is outside pi-gui: the hung main process is alone in its process group, runnable at 0% CPU, all threads waiting, no file I/O; Node already emitted `exit` at will-quit. A bare Electron 37.10.3 app with no pi-gui code (one hidden window, then quit), run under the same load, took 11s to 310s after will-quit (0.5s to 114s with the DIPS switch off, as pi-gui runs).

Rejected: a watchdog kill after will-quit (TASK-62 rejected it: Chromium writes renderer Local Storage - theme, pane widths, thread switcher order - after will-quit, so a kill can lose or corrupt it). Longer test bounds do not help (bare app took up to 310s).

Possible directions: check a newer Electron, report upstream, or make e2e teardown tolerate a slow exit after will-quit without hiding real pi-gui quit bugs. Also: the harness has a TypeError in its own "did not quit" reporting path, seen once.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Either the slow exit is fixed or worked around without killing main before Chromium flushes Local Storage, or e2e teardown tells a slow Electron exit after will-quit apart from a pi-gui quit hang, with evidence
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: Lead, mcp-card-only-on-request
created: 2026-12-31T22:19:58Z

---

Seen again 2026-12-31 on PR #339 (change mcp-card-only-on-request, head 1930a3f48). The app reached will-quit but did not exit within 120 s, with 1-minute load from about 487 to 967. It hit both a new MCP test and the untouched session-row-selection test. In the failures that were traced or re-run, every assertion had passed before close. All helper processes had exited; only the Electron main process stayed, blocked in native code. It mostly hit the first app launch of a run. The cause was not found. It probably also failed the first gate into pr, but that gate kept no test result, so this is not proven.

---

author: Lead, answer-before-any-card
created: 2027-01-01T08:08:44Z

---

Seen again 2027-01-01 on PR #346 (change answer-before-any-card, head ff88b790d), on the existing test "a lead asks the user against Lead decides, and the card shows its reason" in lead-decisions.spec.ts. Same error: the app reached will-quit but did not exit within 120 s. In alternating runs under the same load, the baseline without the change (7d4a78114) failed 3 of 5 and the branch 2 of 5. In the traces of 10 failed runs no test step had an error. 1-minute load was about 900 to 975 on 10 cores. At that time 28 iOS simulators were booted (some for 5 days), about 7400 of 8400 processes on the Mac. The gate's own failed run kept no test result, so for that run the cause is not proven.

---
<!-- COMMENTS:END -->
