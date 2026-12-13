---
id: TASK-5
title: 'Lifecycle plugin: task state, stages and the stage in the thread title'
status: Done
assignee: []
created_date: '2026-12-05T17:58:49Z'
updated_date: '2026-12-05T19:19:58Z'
labels:
  - plugin
  - lifecycle
  - ux
milestone: m-0
dependencies:
  - TASK-4
references:
  - >-
    /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi agent setup -
    design.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi MVP build plan.md
priority: high
type: feature
ordinal: 5000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: every task follows one fixed lifecycle, and the stage must be something code can read and the user can see. A stage that only lives in the model's memory is lost on restart or when history is compressed, and cannot be used by a gate.

Stages, in order: Discuss -> Design -> Build -> PR -> Review -> Monitor -> Done.
- Discuss: the lead gathers requirements with the user in the task thread.
- Design: the lead writes an OpenSpec change in the task's worktree (proposal, design, specs whose scenarios are the acceptance criteria).
- Build: an implementer builds, a separate verifier checks every scenario.
- PR: the draft PR opened during Build is marked ready.
- Review: one reviewer reviews the diff against the OpenSpec change.
- Monitor: the PR Babysitter keeps the PR healthy until the user merges.
- Done: the OpenSpec change is archived and the lead proposes closing.

Decided:
- The stage is state held by the extension. It changes only through one tool, `set_stage({ stage, task_name?, change? })`, which runs that transition's gate first. There is no other way to move stage.
- State lives in files in the worktree, so a lead can pick up after a restart or after its history is compressed: `<worktree>/.pi/task/state.json` holds the stage, the task name and the OpenSpec change name. `.pi/task/` is added to the checkout's git exclude file (once) so it is never committed. The other state files are the OpenSpec change itself, an evidence file and a review log.
- A thread in a task worktree with no brief header is the lead and starts in Discuss.
- The lead's thread title carries the stage, for example `[Design] billing export`, and the stage is also shown as status text. pi-gui does not render custom terminal UI from extensions; only select, confirm, input and editor popups, toasts, status text, the thread title and plain-text widget lines work, so the title and status text are the available places. Showing the title live relies on the fork patch in the session supervisor.

Cases the build plan calls out for review:
- A thread in the repo's primary checkout (not a task worktree): the lifecycle stays passive, with no edit blocking and no stage in the name.
- A repo without `openspec/` or without `backlog/`: the extension must not throw; it only adds the always-on note.

Deferred: reporting each stage change to the Chief (the Chief is a Later task).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 node --test in plugins/lifecycle passes the state tests in temp git repos: the primary checkout is not a task worktree, a git worktree add folder is, state round-trips through .pi/task/state.json, and .pi/task/ appears exactly once in the exclude file after two writes
- [ ] #2 A test asserts the lead's session name with a stage is '[Design] bump pi' for task 'bump pi'
- [ ] #3 In pi-gui, a new Worktree thread with no brief header shows a title starting '[Discuss]' after its first run, without restarting the app
- [ ] #4 A set_stage call whose gate fails returns the failures and leaves .pi/task/state.json unchanged
- [ ] #5 After quitting and relaunching pi-gui, the lead reads its stage from .pi/task/state.json and the title still shows it
- [ ] #6 A thread started in the primary checkout gets no stage in its name and its edits are not blocked
- [ ] #7 Starting a thread in a repo with no openspec/ and no backlog/ folder produces no extension error
- [ ] #8 git status --short in a task worktree never lists .pi/task/
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Done 2026-12-05. Stages discuss, design, build, pr, review, monitor, done in src/stages.ts; state in .pi/task/state.json (kept out of git) in src/state.ts; the lead's title is '[Stage] task'. The set_stage tool is the only way to change stage. Specs: task-stages, task-state.
<!-- SECTION:FINAL_SUMMARY:END -->
