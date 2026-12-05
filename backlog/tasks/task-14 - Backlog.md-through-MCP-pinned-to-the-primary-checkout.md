---
id: TASK-14
title: Backlog.md through MCP, pinned to the primary checkout
status: Done
assignee: []
created_date: '2026-12-05T18:01:17Z'
updated_date: '2026-12-05T19:20:05Z'
labels:
  - backlog
  - mcp
  - plugin
milestone: m-0
dependencies:
  - TASK-5
references:
  - >-
    /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi agent setup -
    design.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi MVP build plan.md
priority: high
type: feature
ordinal: 14000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: the intent of the whole setup is to remove friction between having an idea and having it worked on properly. An idea mentioned to any thread ("btw I had this idea") must end up written down in the right repo without derailing the work in progress. Backlog.md (`backlog.md` npm package, Markdown task files in the repo's `backlog/` folder) holds what might be worked on. Picking an item up creates an OpenSpec change, and the task links to it.

Decided:
- Backlog support has no skill. Backlog.md is driven through its own MCP server (`backlog mcp start`, a local stdio server).
- The plugin adds a short always-on section to the system prompt saying when to capture an idea and which tools to use. The long guidance is Backlog.md's own guide, read on demand from the server (`backlog://workflow/overview`). Workers get one line instead: report ideas to the lead.
- The few everyday tools are exposed directly and the rest on demand, to keep context cost low (anti-goal: every thread paying the context cost of hundreds of MCP tool definitions).
- Why MCP instead of the CLI: typed inputs instead of shell quoting, and the stage gate can allow backlog tool calls by name while code edits are blocked.

One shared backlog per repo: a task created from a worktree lands in that worktree as an uncommitted file and is invisible to the main checkout. So the server is pinned to the repo's primary checkout (`BACKLOG_CWD`, set per thread by the plugin) with Backlog.md's `autoCommit` on. The build plan registers it from the extension with `registerMcpServer("backlog", ...)` and `BACKLOG_CWD` set to the primary checkout, only when `backlog/` exists there.

Consequence, accepted as the writer's call: backlog changes are small direct commits on the main line (`jk` in this fork), outside the PR flow. Code stays on task branches.

Verified 2026-12-05 in a throwaway test (pi 1.4.0's own MCP client code against Backlog.md 1.57.4): pi starts a local MCP server in the thread's folder and also reports that folder as the workspace root, in both 1.4.0 and 1.8.0, and Backlog.md finds the right repo from either signal. Two repos returned their own tasks; a worktree resolved to itself. With the pin, a task created from a worktree thread landed in the primary checkout and was committed there.

State: Backlog.md is initialised in this fork on `jk` with `auto_commit: true` (commit `673d326`). The plugin side (MCP registration, the pin, the always-on section) is not built yet.

Superseded text: the design's Chief section and its list of writer's calls say "every idea starts a task immediately; no backlog". The MVP section, written later, replaces that with Backlog.md.

Left to the builder: which tools count as everyday, and the exposure settings.

MVP done-when check covered here: "an idea given to any thread ends up as a Backlog.md task in the right repo".
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 grep auto_commit backlog/config.yml prints auto_commit: true
- [ ] #2 From a thread in a task worktree, creating a task with the backlog MCP tool adds a file under the primary checkout's backlog/tasks/ and a new commit on jk there, and git -C <worktree> status --short backlog prints nothing
- [ ] #3 Telling a lead thread and a worker thread 'btw I had this idea' each results in a new entry in backlog task list --plain run in the primary checkout (the worker's through the lead)
- [ ] #4 With the stage at discuss, a backlog MCP tool call succeeds while an edit to a source file is refused
- [ ] #5 In a repo whose primary checkout has no backlog/ folder, no backlog server is registered and the thread starts without error
- [ ] #6 A test asserts always.md says when to capture an idea and names the backlog tools, and each worker prompt carries the one line to report ideas to the lead
- [ ] #7 A new thread's initial tool list contains only the everyday backlog tools; the others are found on demand
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Done 2026-12-05. The plugin registers Backlog.md's MCP server per thread with BACKLOG_CWD set to the repository's primary checkout; autoCommit is on. Verified before building (pi's MCP client against Backlog.md 1.57.4) and in the real run, where agents filed TASK-37 to TASK-43 from a worktree and they landed on jk.
<!-- SECTION:FINAL_SUMMARY:END -->
