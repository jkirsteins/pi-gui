---
id: TASK-281
title: 'Epic: pi-gui stays responsive (lag and performance improvements)'
status: To Do
assignee: []
created_date: '2026-12-09T17:23:27Z'
updated_date: '2026-12-09T17:25:05Z'
labels:
  - desktop
  - performance
  - epic
dependencies:
  - TASK-276
  - TASK-275
  - TASK-204
  - TASK-204.1
  - TASK-204.3
  - TASK-204.4
  - TASK-204.5
  - TASK-204.6
  - TASK-204.7
  - TASK-204.8
  - TASK-204.9
  - TASK-204.10
  - TASK-204.11
  - TASK-204.12
  - TASK-257
  - TASK-279
  - TASK-277
  - TASK-230
  - TASK-198
  - TASK-62
  - TASK-187
  - TASK-215
  - TASK-242
  - TASK-251
  - TASK-278
  - TASK-255
  - TASK-248
  - TASK-252
  - TASK-249
references:
  - >-
    backlog/tasks/task-246 -
    Measure-where-pi-guis-lag-comes-from-during-normal-use.md
priority: high
type: feature
ordinal: 290000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user's base requirement is that the UI is always responsive: typing, clicking and switching threads never wait, and startup is instant. TASK-246 measured where lag comes from in real use, before and after TASK-147. TASK-147 removed the long freezes in main (max 12.2 s -> 1.4 s). Typing still waits a median of about 560 ms, mostly because the renderer re-handles and re-renders the full app state on every push. See TASK-246's notes for the numbers. The recordings are in ~/Downloads/lag-results/.

This epic groups every open performance task. It is done when all of them are done or closed. Re-measure with the lag probe after each track lands (PI_GUI_LAG_PROBE=1, then `pnpm --dir apps/desktop run lag-report`), and add a task here for each new large source of lag.

Tracks and suggested order:

1. Find out first
- TASK-276 (spike, high): did TASK-147 multiply session events and state pushes (sessionUpdated 23k/h -> 137k/h)? A fix here cuts work in both main and the renderer.

2. Renderer: the lag the user feels while typing
- TASK-275 (high): stop re-handling and re-rendering the full app state on every push.
- TASK-204 (high): the umbrella for renderer-owned UI state, pending states and async actions. Its open subtasks are linked directly too: 204.1, 204.3 to 204.12. 204.2 is done.

3. Main process: remaining freezes
- TASK-257: a slash command sent while pi starts freezes other window actions.
- TASK-279 (high): UI state persistence, about 45 ms of synchronous work per write, 52 s/h.
- TASK-277 (medium): turn changes, about 140 ms per call.
- TASK-230 (low): backlog repository listing, about 135 ms per call.
- TASK-198: workspace icon PNG decode runs synchronously on main. A large PNG blocked it about 1.9 s.
- TASK-62: quitting takes up to about 23 s while provider HTTP connections are open.

4. Machine load and memory
- TASK-187 (high): pause running threads when machine load is high.
- TASK-215 (low, spike): share one headless Chrome between threads.
- TASK-242: runtime processes keep old extension view declarations in memory until the family process exits.

5. Measurement tooling (keeps the next measurements trustworthy)
- TASK-251 (high, bug): the workload's default results folder is wiped by Playwright.
- TASK-278 (medium): tag the remaining untagged main time.
- TASK-255 (medium): startup milestones. The user reports startup takes a couple of seconds and should be instant.
- TASK-248 (medium): compare a before report with an after report.
- TASK-252 (low): load extensions and MCP servers in the scripted workload.
- TASK-249 (low): keep file paths out of recorded targets.

Related but not linked:
- TASK-214 (shared MCP servers): its PR #50 is merged, but the task still shows To Do and should be closed by its owner.
- TASK-216 (Rust rewrite feasibility): a strategic alternative, not an incremental fix.

The tasks are linked as dependencies, not subtasks: they existed before this epic, and the backlog tools cannot change an existing task's parent. To run this epic with the epic workflow (TASK-219), the tasks would need this epic as their parent.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Every linked task is done or closed
- [ ] #2 A real session recorded with the lag probe on jk after the last linked task shows a median slow keydown in the composer under 100 ms and no main-process stall over 500 ms on a calm machine
- [ ] #3 Each new large source of lag found by a re-measurement has its own task linked here
<!-- AC:END -->
