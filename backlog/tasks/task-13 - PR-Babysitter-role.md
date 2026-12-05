---
id: TASK-13
title: PR Babysitter role
status: Done
assignee: []
created_date: '2026-12-05T18:00:31Z'
updated_date: '2026-12-05T19:20:04Z'
labels:
  - plugin
  - lifecycle
  - review
milestone: m-0
dependencies:
  - TASK-8
  - TASK-11
  - TASK-12
  - TASK-14
references:
  - >-
    /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi agent setup -
    design.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi MVP build plan.md
priority: high
type: feature
ordinal: 13000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: after a PR opens, keeping it mergeable is chores: the base moves, a check fails, a comment arrives. The user should only be asked for decisions and for the merge itself. The PR Babysitter is a worker thread that does those chores without being asked.

What it is: a worker thread the lead starts when the PR opens, named `PR Babysitter: <task>`. It runs until the PR is merged or closed. This is the Monitor stage of the lifecycle.

On every wake-up it does, in order:
1. State. If the PR is merged or closed, report to the lead and stop.
2. Branch. If the base branch moved or there are conflicts, merge the base branch into the PR branch, resolve the conflicts and push. No rebasing and no force-pushing, ever: review history stays intact and nothing on the remote is rewritten.
3. CI. If a check fails, read its logs, fix the cause and push. At most 3 attempts per distinct failure, then stop and ask the user.
4. Review feedback. Each comment is sorted into one of three: apply now (mechanical, unambiguous and inside the change's scope); needs a decision (collected and put to the user as one batched question, never guessed); out of scope (filed as a Backlog.md task). It replies on each comment thread with what was done. Findings from agent reviewers follow the blocking rules in "Review without loops"; a comment from the user is treated as a request.
5. Ready. When checks are green, the branch is current and nothing is open, tell the user the PR is ready to merge, then keep watching at a slower pace.

Rules:
- It never merges. Only the user merges.
- It also applies the always-push check on every wake-up and pushes anything left behind.
- After anything it pushes, the change's scenario commands are re-run, so a fix cannot quietly break acceptance.
- Model rule: it does the diagnosis, git work and conflict resolution itself on Opus. A fix that changes behaviour goes to the task's implementer on Sonnet. This was the writer's call, kept so that "implementation is always Sonnet" holds.

Pacing is left to the builder: pi-gui's scheduled tasks can message an existing thread on an interval (minimum one minute), or the thread can block on `gh pr checks --watch`. The build plan writes the loop with `create_scheduled_task`.

MVP done-when check covered here: "a PR Babysitter thread brings a PR with a failing check and an out-of-date branch back to green without being asked".
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 plugins/lifecycle/prompts/babysitter.md exists and a test asserts it lists the five steps in order and the rules never merge, no rebase, no force-push
- [ ] #2 In pi-gui the thread is named 'PR Babysitter: <task>' in the sidebar and its model chip shows Opus 5.5
- [ ] #3 Given a test PR with a failing check and a base branch that has moved, gh pr checks reports all checks passing and gh pr view --json mergeStateStatus is neither BEHIND nor DIRTY after the babysitter has run, with no user message sent to it
- [ ] #4 git log on the PR branch shows the base was merged in, and gh api repos/jkirsteins/pi-gui/issues/<n>/timeline lists no head_ref_force_pushed event
- [ ] #5 Every review comment on the test PR has a reply from the babysitter saying what was done, and an out-of-scope comment appears as a task in backlog task list --plain
- [ ] #6 With a check that cannot be fixed, the babysitter stops after 3 attempts on that failure and asks the user
- [ ] #7 After the PR is merged or closed, the babysitter reports to the lead and no further scheduled wake-up fires for it
- [ ] #8 gh pr view --json state for the test PR never becomes MERGED through an action of the babysitter
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Done 2026-12-05. prompts/babysitter.md. In the first real run the babysitter created its own scheduled wake-up, merged the moved base branch into the PR branch without conflicts, re-ran the checks, pushed, and reported PR 1 ready to merge. It never merges.
<!-- SECTION:FINAL_SUMMARY:END -->
