---
id: TASK-244
title: 'Task context surfaces: task tabs in the side panel and a floating task summary'
status: To Do
assignee: []
created_date: '2026-12-08T13:32:01Z'
labels:
  - desktop
  - ux
  - lifecycle
dependencies: []
references:
  - apps/desktop/src/features/workbench/workbench.tsx
  - apps/desktop/contracts/workbench.ts
  - apps/desktop/src/app/topbar.tsx
  - examples/desktop-extensions/README.md
priority: medium
type: feature
ordinal: 251000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: while a task runs, the information about it is spread across the transcript, GitHub, the backlog and the browser. The user wants one place in the app that shows what is relevant to the task at hand. The exact content is NOT decided yet; this ticket records the idea and the first candidates.

This is likely two separate surfaces (see subtasks):
1. Task tabs in the right side panel (the existing workbench) - large, tabbed views.
2. A floating task summary popover opened from a topbar button - small, glanceable facts.

Candidate content (to be narrowed down later):
- Screenshots and mockups attached to or produced by the task
- An embedded browser (Chrome) to test UI changes, with a "Preview" tab
- Linked tickets (backlog task, Jira/other issue keys)
- The open pull request: link, draft/ready, CI checks, review state, mergeability
- A checklist of expected vs done work (OpenSpec scenarios and their checks, plan steps, review findings)
- The lifecycle flow as a diagram: stages, current stage, gates passed (mockup "Intent & Flow" tab)
- Environment and cost: local or remote, repository, branch, cost so far, turn count, files changed with +/- lines

Mockup notes (screenshots shared in the thread that created this ticket, not stored):
- Side panel: browser-style tabs ("Preview", "Intent & Flow", "Agents", a "+" to add a tab), plus buttons to pop out / toggle the panel. "Intent & Flow" shows collapsible "Updates" and per-topic "Ask me / Decide" toggles, then a vertical flow chart: Intent validated -> Working -> Reviewing -> Finishing -> Monitoring the PR -> End, edges labelled review / clean / finish / pr, each node marked done or pending and tagged with the ticket key.
- Floating panel: a card anchored under a topbar button, sections ENVIRONMENT (running locally, repository, branch), CHAT (cost, turns), WORK (ticket key, N files changed +X -Y, "Open in Browser Preview").

What already exists:
- The right side panel is the workbench: apps/desktop/src/features/workbench/ (workbench.tsx, workbench-state.ts, use-workbench.ts). Its tools are typed ToolRef entries in apps/desktop/contracts/workbench.ts (changes, files, terminal, extension tools), with per-task saved layout, tab shortcuts and a topbar toggle (apps/desktop/src/app/topbar.tsx).
- Desktop extension views: examples/desktop-extensions/ (github, pr-review, test-runs, trace, usage). Some candidate tabs may fit as extension tools rather than app patches.
- Related: TASK-32 (panel showing a thread's instructions and loaded files - could become one tab here), TASK-204.5 (instant side panel toggles).

Open questions:
- Which content goes in the side panel, which in the floating summary, and which in both?
- Built-in workbench tools, or desktop extension views fed by the lifecycle plugin?
- Is the floating summary per thread or per task (lead and its workers share one task)?
- Embedded browser: Electron webview/WebContentsView in the panel vs reusing the chrome devtools MCP?
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The content of each surface is decided and written into the subtasks before any build work starts
- [ ] #2 Both subtasks are done
<!-- AC:END -->
