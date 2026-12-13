---
id: TASK-8
title: Build to PR gate and the always-push rule
status: Done
assignee: []
created_date: '2026-12-05T17:59:35Z'
updated_date: '2026-12-05T19:20:01Z'
labels:
  - plugin
  - gates
  - lifecycle
milestone: m-0
dependencies:
  - TASK-7
references:
  - >-
    /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi agent setup -
    design.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi MVP build plan.md
priority: high
type: feature
ordinal: 8000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: two rules meet here. First, no agent approves its own work, so leaving Build needs proof from a separate verifier that every scenario passes. Second, "always push": work never sits only on the local machine.

The always-push rule:
- The implementer commits and pushes after every scenario that passes, not at the end.
- A draft PR is opened at the first push in Build, so CI runs on every later push. It is marked ready for review when the Build -> PR gate passes.
- The Build -> PR gate and the PR -> Done gate both fail if the worktree has uncommitted changes, if the local branch is ahead of its remote, or if no PR exists for the branch. The build plan puts this in one function, `pushedState(root, exec)`.
- The PR Babysitter checks the same thing on every wake-up and pushes anything left behind.

This is a stated exception to the user's general git rule (commit and push only when the user asks): the design says this stage does so. PRs target `jkirsteins/pi-gui` base `jk`, never upstream. The PR lists the scenarios and their evidence.

The Build -> PR gate:
- Script (`buildToPr(root, change, exec)`): every scenario's "Verified by" command passes when re-run now; the evidence file was written by the verifier; the repo's baseline checks pass; `pushedState` passes.
- Gate agent (one call, fixed checklist, must cite file and line, may not add requirements): does the diff stay inside the proposal's scope?

How Build is driven up to this gate: the lead works scenario by scenario. The implementer (Sonnet) builds. A separate verifier (Opus) that does not edit code runs the "Verified by" commands and records command, exit code and output in the evidence file. A failure goes back to the implementer with the output. After 3 failed attempts on one scenario the lead stops and asks the user.

Superseded text: the design's older lifecycle section says the lead commits, pushes and opens the PR at the PR stage. The always-push section replaces that with a draft PR at the first push in Build.

Left to the builder: the evidence file's name and format, and how the gate tells that the verifier wrote it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 node --test passes the gate tests with a fake exec: buildToPr re-runs every scenario check and fails on the first non-zero exit, and fails when pushedState fails
- [ ] #2 node --test passes the pushedState tests: fails on a dirty tree, fails on commits ahead of the remote, fails when gh pr view finds no PR, passes when clean, pushed and a PR exists
- [ ] #3 A test asserts buildToPr fails when the evidence file is missing
- [ ] #4 In pi-gui, set_stage to pr with an uncommitted change in the worktree is refused and the message names the uncommitted change
- [ ] #5 During a real run, gh pr view --json isDraft prints true after the implementer's first push in Build and false after the gate passes
- [ ] #6 gh pr view --json baseRefName,headRepositoryOwner for a task PR prints base jk on jkirsteins/pi-gui
- [ ] #7 The gate agent fails a fixture diff that changes a file outside the proposal's scope and cites the file and line
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Done 2026-12-05. set_stage pr re-runs every scenario's check, requires a clean tree, a pushed branch and an open pull request, refuses if the specs changed after approval, then runs a scope check. Role prompts require commit and push after every passing scenario and a draft PR at first push. Spec: build-gate.
<!-- SECTION:FINAL_SUMMARY:END -->
