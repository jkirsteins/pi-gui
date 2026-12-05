---
id: TASK-11
title: Role prompts for lead, implementer, verifier and reviewer
status: Done
assignee: []
created_date: '2026-12-05T18:00:29Z'
updated_date: '2026-12-05T19:20:03Z'
labels:
  - plugin
  - lifecycle
milestone: m-0
dependencies:
  - TASK-4
  - TASK-10
references:
  - >-
    /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi agent setup -
    design.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Build ledger.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi MVP build plan.md
priority: high
type: feature
ordinal: 11000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: role briefs are the second of the three layers that drive the lifecycle. Each agent needs to know exactly what its role does, what it must not do, and what to hand back, and this must not depend on the model remembering to load anything.

Decided:
- One Markdown prompt file per role in the plugin: `prompts/lead.md`, `prompts/implementer.md`, `prompts/verifier.md`, `prompts/reviewer.md` (the PR Babysitter has its own task). The extension appends the always-on prompt and the thread's role prompt to the system prompt on every run.
- Every worker is started from a template the lead fills in: its role, the path of the OpenSpec change, the scenarios it owns, and exactly what to return. The first line is the brief header `Role: <role> | Effort: <effort> | Task: <task name>`.
- The design first described role instructions as pi skills in `~/.pi/agent/skills` and left the attachment method to the builder. The build plan chose prompt files injected by the extension.

What each role prompt must say (from the design):
- Lead (Opus): drives the lifecycle through `set_stage`. In Discuss it gathers requirements with the user. In Design it writes the OpenSpec change (proposal, design, specs whose scenarios are the acceptance criteria, each with a "Verified by" command), tests every assumption first and records the result. In Build it works scenario by scenario, starting an implementer and a separate verifier as child threads with role briefs, choosing their effort but never their model. A failed scenario goes back to the implementer with the output; after 3 failed attempts on one scenario it stops and asks the user. The same cap of 3 applies to fixing CI failures. It never merges a PR. It captures ideas as Backlog.md tasks.
- Implementer (Sonnet): builds against the approved change only. Commits and pushes after every scenario that passes and opens a draft PR at the first push. Reports ideas to the lead instead of filing them.
- Verifier (Opus): does not edit code. Runs each scenario's "Verified by" command and records command, exit code and output in the evidence file. No agent approves its own work.
- Reviewer (Opus): is given the diff and the OpenSpec change and follows the rules in "Review without loops".
- Every worker: report back to the lead with pi-gui's existing message tool when finished. This is needed because `create_child_thread` returns at once ("initialPrompt: running") and the parent is not woken when the child finishes (spike result). An automatic notification is a Later task.

Instruction-only in the MVP, not enforced by code: workers reporting back to the lead, and limits on what workers may touch beyond the stage gate.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 plugins/lifecycle/prompts/ contains lead.md, implementer.md, verifier.md and reviewer.md, and each is plain ASCII
- [ ] #2 A test asserts the system prompt for a thread with role X contains prompts/X.md and none of the other role files
- [ ] #3 A test asserts implementer.md, verifier.md and reviewer.md each tell the worker to report back to the lead with the message tool
- [ ] #4 A test asserts implementer.md states commit and push after each passing scenario and a draft PR at the first push
- [ ] #5 A test asserts verifier.md states it must not edit code and must record command, exit code and output in the evidence file
- [ ] #6 A test asserts lead.md states the cap of 3 attempts per scenario, that agents choose effort but never model, and that the lead never merges
- [ ] #7 After Build in a real run, the evidence file lists a command, exit code and output for every scenario, and git log shows no commit from the verifier thread's run
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Done 2026-12-05. plugins/lifecycle/prompts/lead.md, implementer.md, verifier.md, reviewer.md. Changed after the first real run: the lead ends its turn while a worker runs instead of polling with sleep, because a worker's report is queued until the lead's turn ends.
<!-- SECTION:FINAL_SUMMARY:END -->
