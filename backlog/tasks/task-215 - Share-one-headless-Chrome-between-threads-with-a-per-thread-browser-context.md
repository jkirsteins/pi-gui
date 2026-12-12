---
id: TASK-215
title: Share one headless Chrome between threads with a per-thread browser context
status: Done
assignee: []
created_date: '2026-12-07T12:39:17Z'
updated_date: '2026-12-12T14:59:42Z'
labels:
  - mcp
  - performance
dependencies:
  - TASK-214
references:
  - >-
    backlog/tasks/task-346 -
    Epic-browser-assistant-the-agent-drives-a-visible-browser-logs-in-with-one-time-approved-credentials-and-hands-off-to-the-user-when-needed.md
parent_task_id: TASK-281
priority: low
type: spike
ordinal: 223000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: after TASK-214, pi-gui runs one chrome-devtools-mcp copy (with its own headless Chrome) per thread that used the browser in the last idle window. Measured: one copy with Chrome and one page is 8 processes, about 1 GB summed RSS (overstated by shared memory). If many threads browse at once, that adds up.

Idea (option B from the TASK-147 / TASK-214 design discussion, 2026-12-07): one shared Chrome, with a pi-gui proxy (for example over CDP) that gives each thread its own browser context and hides every other context from it, so memory stays nearly flat. Chosen against for now because it is a large, fragile build and was not spiked. chrome-devtools-mcp itself cannot isolate clients in one process: stdio only (one client), one selected page per process, and list_pages lists every page of its browser; new_page's isolatedContext is chosen by the model and does not hide other pages.

Start with a spike: prove that a thread can neither see nor act on another thread's pages, and measure the memory saved against TASK-214's per-thread copies. Only build it if the saving is worth the complexity.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A spike shows whether one Chrome can serve several threads with no thread able to list, read or act on another thread's pages
- [x] #2 The spike measures memory for N browsing threads against TASK-214's one-copy-per-thread approach and records the result
- [x] #3 A recommendation to build or drop the approach is recorded in this task
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-12: The browser assistant epic TASK-346 needs a visible, per-task browser with logged-in sessions that are wiped afterwards. Its discovery TASK-346.1 should weigh this shared-Chrome idea, since per-thread isolation matters even more once credentials are involved.

2026-12-12: Picked up by the TASK-281 epic workflow as a Plan task (spike). Plan file lives in the task worktree at .pi/task/plan.md. Expected to end as completed with results and a build-or-drop recommendation recorded here.

2026-12-12 SPIKE RESULT: DROP. Chrome 158, chrome-devtools-mcp 1.15.0, macOS, one shared headless Chrome plus a spike proxy with one browser context per thread. Raw data and code: /tmp/t215-spike/ (results/ folder).

1. ISOLATION: SHOWN. P1 to P11 all PASS in the final run (repeated once, same result). P1 list_pages shows only A's page. P2 getTargets and P3 getBrowserContexts show only A's. P4 attach/activate/close/getTargetInfo/autoAttachRelated/getWindowForTarget with B's target id, and a command on B's sessionId: all refused, B's page unchanged. P5 new_page (with and without isolatedContext) lands in A-owned contexts, invisible to B. P6 Browser.close, disposing B's context, attachToBrowserTarget, exposeDevToolsProtocol refused, Chrome and B alive. P7 B's context ids refused; A sees no bsecret cookie or localStorage on the same site. P8 /json, /json/list, /json/version, /json/new and a wrong token all rejected. P9 PASS only through the fallback: the first run FAILED, a trace started from A's page session (5.5 MB) contained B's URL b-secret.localhost (results/p9-first-run-leaking-trace.json). Tracing is browser-wide and cannot be filtered, so the proxy refuses Tracing.start and performance tracing is unavailable under a shared Chrome. P10 normal use (navigate, snapshot, click, snapshot, screenshot, evaluate 6*7, close_page) PASS. P11 passive scan of the 48 messages a raw client received PASS (the 'b-secret' string is only checked before P7, since P7 has A open b-secret.localhost/ itself). Puppeteer's browser-level auto-attach attaches to other clients' tabs, so the proxy must detach foreign attaches (20 times in the final run).
Policy change: the plan's strict policy refused two calls normal use sends, Target.getDevToolsTarget and Storage.getStorageKey (harmless, tools still worked). I now allow getDevToolsTarget with an owned targetId and getStorageKey on target sessions. Then normal use (P10 and all 12 shared memory runs) has 0 refused calls.

2. MEMORY (median of 3 repeats; footprint counts shared memory once; per thread: navigate to a 2000-node page with a cross-site iframe, snapshot, screenshot, measure after 10 s):
| N | arm | processes | summed RSS MB | footprint MB | saving MB | saving % |
| 1 | per-thread | 8 | 859 | 271 | | |
| 1 | shared | 10 | 1051 | 336 | -65 | -24% |
| 3 | per-thread | 24 | 2580 | 822 | | |
| 3 | shared | 16 | 1891 | 687 | 135 | 16% |
| 5 | per-thread | 40 | 4285 | 1363 | | |
| 5 | shared | 22 | 2724 | 1061 | 302 | 22% |
| 8 | per-thread | 64 | 6770 | 2190 | | |
| 8 | shared | 31 | 3966 | 1584 | 606 | 28% |
The proxy (own Node process here) is about 120 MB RSS, 46 MB footprint, included in the shared rows. The saving is small because each thread keeps its own chrome-devtools-mcp Node process and page renderers. An extra thread costs about 178 MB footprint shared against 274 MB per-thread.

3. BUILD COST: proxy.mjs 203 non-blank non-comment lines. 32 CDP request methods named in its policy, plus a blanket refusal of all other Browser.*, Storage.*, SystemInfo.* methods, plus 7 filtered event types. Refused by normal use: none after the two changes. Lost tool: performance tracing. Unprobed: extensions, PWA, Lighthouse, screencast, heap snapshots, WebAuthn, off-by-default tools. Not tested: Chrome crash recovery (one crash ends browsing for every thread), TASK-214 idle shutdown interplay, upgrade fragility, securing the debug port (a real build would use --remote-debugging-pipe).

4. RECOMMENDATION: DROP. (1) isolation shown: HELD, with Tracing.start refused. (2) N=3 saving >= 500 MB and >= 40%: FAILED, 135 MB and 16%. (3) saving at N=5 larger than at N=3: HELD, 302 against 135 MB. (4) <= 400 lines and <= 30 methods: FAILED, 203 lines but 32 methods. (5) no refused call in normal use: HELD only after the two policy changes, otherwise FAILED. Even at N=8 the saving is 606 MB (28%). The proxy works, but it would be a security boundary for a saving too small at realistic thread counts.

5. TASK-346.1: isolation is shown, so one visible Chrome with one browser context per task is a viable base for the browser assistant, and disposing the context drops its in-memory session. Memory is no reason to choose it (about 96 MB saved per extra task). With credentials the proxy becomes a security boundary that needs its own review, and tracing, Chrome crash and the debug port need decisions. The policy in /tmp/t215-spike/proxy.mjs is a starting point.

Follow-up: none, since the recommendation is drop. If built anyway: 'Run chrome-devtools-mcp threads against one shared Chrome through a per-thread context proxy'.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Completed without a merge: Spike answered. One shared Chrome behind a per-thread CDP proxy can isolate threads: all 11 probes passed, but only with Tracing.start refused. The memory saving is too small to justify the build: 135 MB (16%) at 3 threads and 606 MB (28%) at 8. The rule needed at least 500 MB and 40% at 3 threads. The proxy also polices 32 CDP methods, over the limit of 30. Recommendation: drop.
<!-- SECTION:FINAL_SUMMARY:END -->
