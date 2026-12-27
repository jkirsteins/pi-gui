---
id: TASK-143
title: >-
  Per-project merge queue that verifies the post-merge result remotely and shows
  progress in the sidebar
status: Done
assignee: []
created_date: '2026-12-06T19:50:13Z'
updated_date: '2026-12-26T16:29:22Z'
labels:
  - lifecycle
  - merge-queue
  - ci
dependencies: []
references:
  - plugins/lifecycle/bin/check-specs.mjs
  - plugins/lifecycle/src/merge-ready.ts
  - plugins/lifecycle/src/gates.ts
  - plugins/lifecycle/prompts/lead.md
  - .github/workflows/ci.yml
  - docs/merge-enforcement.md
  - >-
    backlog/tasks/task-142 -
    Offer-to-merge-a-ready-pull-request-from-a-question-card.md
  - >-
    backlog/tasks/task-217 -
    Project-lead-one-project-wide-chat-that-drives-an-umbrella-task-and-its-dependency-graph-to-merged-PRs.md
  - >-
    backlog/tasks/task-219 -
    Epic-workflow-run-a-backlog-parent-tasks-dependency-graph-as-parallel-task-leads-shown-as-its-own-kind-of-thread.md
priority: medium
type: feature
ordinal: 143000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
## Goal
When a task is told to merge, its PR is not merged immediately. It is added to a per-project merge queue. The queue lands PRs one at a time, in order: bring the PR up to date with the base branch, resolve conflicts if any, verify the post-merge result, then merge and move to the next one.

## Product requirements (from the user)
- Run as remotely as possible, to free up the local machine. Verification of the post-merge candidate (CI jobs and the OpenSpec acceptance criteria) should run on GitHub Actions, not locally.
- Show queue progress somewhere in the sidebar (for example: position in queue, which PR is at the head, current step such as "merging base", "resolving conflicts", "checks running", "merged", "ejected").

## Why (evidence gathered 2026-12-06)
- 23 PRs into `jk` in about 1.5 days, 4 to 6 open at once; #18, #21 and #23 merged within 5 minutes of each other.
- 14 "merge jk into branch" commits in two weeks, so parallel tasks collide often.
- `jk` has no branch protection and no rulesets, and no CI has ever run, so nothing verifies the merged result. Two PRs that pass separately can break `jk` together (semantic conflicts).

## State of the art (summary)
- Core rule (bors, "Not Rocket Science"): test the merge result, not the branch; only advance the base to a commit that passed.
- GitHub merge queue: temporary merge_group branches (base + queued PRs ahead + this one), batching, parallel speculative groups, ejects on failure. Only available for organization-owned repos (or Enterprise); `jkirsteins/pi-gui` is a personal-account fork, so it is not available. It never resolves conflicts.
- GitLab merge trains: same idea, up to 20 speculative pipelines.
- Mergify, Trunk, Aviator, Graphite: batching with bisection, priority lanes, parallel queues partitioned by affected paths, flaky-test retries, stack awareness.
- Uber SubmitQueue: probabilistic speculation plus build-target conflict analysis.
- The gap: none resolve conflicts; they bounce the PR to a human. Agent-driven conflict resolution, using the OpenSpec change as context, is the novel part.

## Recommended shape (discussed, not yet approved)
- "Merge" from the user (typed or via TASK-142's card) enqueues instead of merging.
- Serial FIFO per project, no speculation or batching (throughput is ~10 to 20 PRs a day).
- Head of queue: merge the base branch into the PR branch (no rebase, per lifecycle rules) and push. Because nothing else lands while it is at the head, the PR head is exactly the tree that will land, so the CI run on that push IS the post-merge check. (Alternative: push a `queue/<pr>` candidate branch with a `push: branches: [queue/**]` trigger, like GitHub's merge_group. Not needed for a serial queue.)
- On conflict: wake that task's lead, which dispatches an implementer with the change as context; then push and re-verify.
- Remote acceptance criteria: a CI job runs `plugins/lifecycle/bin/check-specs.mjs`, which runs every "Verified by" command under `openspec/specs`. Archived changes merge their scenarios into `openspec/specs`, so this covers this PR's criteria plus every earlier task's (regression suite). Note `pull_request` runs alone test `refs/pull/N/merge`, which goes stale once the base moves; the queue's push of the updated head fixes that.
- Merge only when the PR's checks are green (`plugins/lifecycle/src/merge-ready.ts` already reads statusCheckRollup), with a merge commit; then pull the primary checkout and advance.
- Failure: eject the PR back to its task thread with the reason; the queue continues.
- Sidebar shows queue state per project and per task.

## Prerequisites / blockers found
- Actions has never run on this repo: it is a fork of `minghinmatthewlam/pi-gui`, and GitHub keeps workflows disabled on forks until enabled in the repo's Actions tab (the workflows API lists none). The user must enable this.
- `.github/workflows/ci.yml` triggers `push` only on `main`, not `jk`; `pull_request` covers PRs into `jk`.
- No CI job runs `check-specs.mjs` yet.

## Caveats for remote acceptance criteria
- Electron/desktop checks need Xvfb or a macOS runner (ci.yml already has Xvfb shards).
- Checks needing a real model provider, credentials or local state only work remotely with GitHub secrets; such checks may need a local fallback or rewording.
- Locally each scenario has a 30 minute timeout (`plugins/lifecycle/src/gates.ts:129`); CI duration adds directly to queue latency.

## Open decisions
- Where the queue runner lives (desktop main process vs. something that survives the app being closed). Remote-first suggests GitHub-side driving where possible, but conflict resolution needs an agent thread.
- Whether a local run of the checks may stand in when Actions is unavailable.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Telling a task in Monitor to merge adds its PR to the project's merge queue instead of merging immediately
- [ ] #2 The queue processes one PR at a time in FIFO order per project and merges the base branch into the PR branch (no rebase) before verifying
- [ ] #3 A merge conflict at the head of the queue wakes that task's lead to resolve it via an implementer, then re-verifies
- [ ] #4 A PR is merged with a merge commit only when its checks on the up-to-date head are green; the primary checkout is then updated and the queue advances
- [ ] #5 A PR that fails verification or cannot be resolved is ejected back to its task thread with the reason, and the queue continues
- [ ] #6 The sidebar shows merge queue progress: queued position, the PR at the head, and its current step
- [ ] #7 Every scenario in the OpenSpec change has a runnable check
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Related, 2026-12-07: TASK-219 (epic workflow) and TASK-217 (project lead) both plan to merge an epic's PRs in dependency order through this queue. If either is built, the queue may need to accept an ordering constraint (do not merge a PR before the PRs it depends on), not only FIFO.

Picked up as OpenSpec change local-merge-queue. Narrowed to a local queue: lanes per repo + base branch, cross-project sidebar section, phone parity. Remote verification of all OpenSpec checks is split into a follow-up task.

AC #4 (remote verification on GitHub Actions) moved to TASK-488.

TASK-488 archived as not needed: Verified-by steps will be removed from specs; the queue must rely only on the PR's existing CI checks.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Local merge queue merged in PR #261: Merge approvals (card, typed, workflow, lead-decided) enqueue per repository + base branch lane; lanes run in parallel; only the head updates once and merges the tested commit after a base check. Failing heads re-run once then go to fixing and keep approval; lanes pause after 3 ejects; Leave queue clears approval. Cross-workspace Merge queue sidebar section, "Approved for merge" line, phone parity (protocol v14). Remote OpenSpec verification dropped (TASK-488 archived).
<!-- SECTION:FINAL_SUMMARY:END -->
