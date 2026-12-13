---
id: TASK-9
title: PR to Done gate
status: Done
assignee: []
created_date: '2026-12-05T17:59:37Z'
updated_date: '2026-12-05T19:20:01Z'
labels:
  - plugin
  - gates
milestone: m-0
dependencies:
  - TASK-8
  - TASK-12
references:
  - >-
    /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi agent setup -
    design.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi MVP build plan.md
priority: high
type: feature
ordinal: 9000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: a task must end in a mechanical way, and finished tasks must not linger. "Done" is not a judgment: all scenario commands pass, CI is green and no blocking finding is open.

The gate:
- Script (`prToDone(root, exec)`): CI is green, and the review log has no open blocking finding. The always-push check also applies: the gate fails if the worktree has uncommitted changes, the local branch is ahead of its remote, or no PR exists for the branch.
- There is no gate agent on this transition; nothing here needs judgment.
- The user merges. Nobody but the user merges: not the lead, not the PR Babysitter. PRs into `jk` are merged with a merge commit.

On merge: the OpenSpec change is archived and the lead proposes closing the task. In the full design the lead also reports to the Chief, which proposes closing and archives the task's threads; the Chief is a Later task. Removing the worktree and branch on close is also a Later task.

What "blocking finding" means is defined by the review rules (see the task "Review without loops"): on lines the PR changed, and one of: breaks a scenario, a bug shown by a failing test or concrete reproduction, a security problem, or a violation of a rule written in the repo's instructions.

Open point: whether GitHub Actions runs on the fork for PRs into `jk` is not established (see the Later task on fork CI). The design does not say what "CI is green" means for a PR with no checks at all.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 node --test passes the gate tests with a fake exec: prToDone fails when a check is failing or pending, fails when the review log has an open blocking finding, fails when pushedState fails, and passes otherwise
- [ ] #2 In pi-gui, set_stage to done is refused while gh pr checks reports a failing check, and the message names the check
- [ ] #3 grep -rn 'gh pr merge' plugins/lifecycle finds no instruction or code that merges a PR
- [ ] #4 After the user merges, the change folder is under openspec/changes/archive/ and openspec validate --strict still exits 0
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Done 2026-12-05. review -> monitor needs a review log with no open BLOCKING line (however decorated) and everything pushed; monitor -> done needs the pull request merged. A repository with no CI checks passes the babysitter's CI step. Spec: review-gate.
<!-- SECTION:FINAL_SUMMARY:END -->
