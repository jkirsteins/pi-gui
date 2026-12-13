---
id: TASK-16
title: Role names visible in the sidebar
status: Done
assignee: []
created_date: '2026-12-05T18:01:20Z'
updated_date: '2026-12-05T19:20:06Z'
labels:
  - ux
  - plugin
  - fork
milestone: m-0
dependencies:
  - TASK-3
  - TASK-4
references:
  - >-
    /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi agent setup -
    design.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Build ledger.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi MVP build plan.md
priority: high
type: feature
ordinal: 16000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: the user wants the agent hierarchy visible in pi-gui as nested threads, and wants to see at a glance which thread is which. A sidebar full of ids or of truncated brief text does not do that.

Decided: every worker thread is named by role and task, for example `Reviewer: bump pi to 1.8`, never an id. The lead's name carries the stage instead, for example `[Design] bump pi to 1.8`.

How: pi-gui titles a child thread from the first 56 characters of its brief and prefers a session name when one is set. So two things are done. Briefs start with the role (the header line `Role: <role> | Effort: <effort> | Task: <task name>`), and the plugin sets the session name from role and task (and updates it with the stage for the lead). The build plan puts the naming in one function, `sessionName(role, task, stage?)`.

Found in the spike: the session name set by the plugin did not show in the sidebar until restart. That is what the fork patch in the session supervisor fixes, so this task depends on it. Also found: the header must be matched on the first line only, or the parent thread gets renamed too.

Names used: `Implementer: <task>`, `Verifier: <task>`, `Reviewer: <task>`, `PR Babysitter: <task>`.

MVP done-when check covered here: "worker threads show their role in the sidebar". The end-to-end task captures screenshots of the sidebar showing the named threads.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A test asserts sessionName returns 'Reviewer: bump pi' for a reviewer and '[Design] bump pi' for the lead in design
- [ ] #2 A Playwright-Electron check finds child threads named 'Implementer: <task>' and 'Verifier: <task>' nested under the lead in the sidebar, without an app restart
- [ ] #3 No worker thread in the sidebar is titled with an id or with the raw first characters of its brief
- [ ] #4 Starting a worker does not change the lead's title to a worker name
- [ ] #5 After quitting and relaunching pi-gui the same names are shown
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Done 2026-12-05. Worker threads are named '<Role>: <task>' and the lead '[Stage] <task>', nested under the lead in the sidebar. Needed the driver patch of TASK-3. Screenshot: Obsidian vault, Pi Setup/attachments/end-to-end-run.png.
<!-- SECTION:FINAL_SUMMARY:END -->
