---
id: TASK-23
title: >-
  Fork patch: start threads in another project with worktree, model, effort and
  flags
status: To Do
assignee: []
created_date: '2026-12-05T18:03:56Z'
updated_date: '2026-12-13T17:14:48Z'
labels:
  - fork
  - plugin
milestone: m-1
dependencies:
  - TASK-4
references:
  - >-
    /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi agent setup -
    design.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Build ledger.md
priority: medium
type: feature
ordinal: 23000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: today an agent can only create a child thread in its own project folder, with only a prompt and no worktree. That is enough for a lead starting workers in its own worktree, but not for the Chief, which must start a task lead in another repo, in a fresh worktree, on a chosen model and effort. In the MVP the user does that by hand on the New thread screen.

What is known about pi-gui (design, constraints):
- Child threads today: created only in the parent's project folder, receive only a prompt, get no worktree. Children can have their own children. Any thread can list (up to 200), read and message threads in every project.
- pi-gui already has the pieces internally: `startThread` (takes a root project, `environment: "worktree"`, provider, model, thinking level, prompt), `addWorkspacePath`, per-thread `setSessionModel` and `setSessionThinkingLevel`, and worktrees on `pi/*` branches under the app's worktree root, pruned at startup when merged and clean.

Decided (design section 3), split by the plugins-first principle:
- Fork patch, kept minimal: pi-gui's thread-creation tool gains optional inputs: target project, new worktree, model, effort, per-thread extension flags. It only exposes what `startThread` already does. No policy lives in the fork.
- Plugin: everything else. It wraps the patched tool as `start_thread`, which replaces direct use of `create_child_thread` for this workflow. Inputs: prompt (the brief), role, optional target project, optional model, optional effort, and whether to create a new worktree.
  - It links the new thread as a child of the caller, so it nests in the sidebar and works with the existing list, read, message and archive tools.
  - The target project may be any project known to pi-gui. A repo known to the registry but not yet a pi-gui project is added; one not cloned is cloned to `~/Projects/<name>` first.
  - Worktree rule: a task thread always gets a new worktree. Workers are created without one and so run inside their task's worktree. One implementer at a time per task by default.
  - Model and effort: defaults come from the role table. The calling agent may set effort only. A model different from the table is accepted only when the user confirms it in a popup, so an agent cannot quietly move implementation off Sonnet.

To verify first, in a throwaway spike (not done yet):
- that a cross-project child nests under its creator in the sidebar. Otherwise it appears under its own project, and the Chief's ledger becomes the cross-task view;
- that a tool-created worktree thread behaves like a manually created one.

The child-finished notification was part of the same patch in the design; it is tracked as its own task.

This is deferred item 3. The patch is a candidate to offer upstream.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 An agent's thread-creation call that names another pi-gui project creates the thread in that project
- [ ] #2 With the new-worktree input set, git -C <target repo> worktree list shows a new worktree on a pi/* branch and the new thread runs in it
- [ ] #3 With model and effort inputs set, the new thread's model chip shows them from its first run
- [ ] #4 With extension flags set, the new thread starts with those flags
- [ ] #5 A call with none of the new inputs behaves exactly as before, and the existing child-thread tests pass
- [ ] #6 The new thread is listed as a child of the caller by the existing list tool, and a Playwright-Electron check records where it nests in the sidebar
- [ ] #7 The plugin's start_thread refuses a model that differs from the role table unless the user confirms in a popup
- [ ] #8 pnpm check exits 0 and the fork patch is one or more focused commits containing no role or model policy
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:14:48Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-24, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
