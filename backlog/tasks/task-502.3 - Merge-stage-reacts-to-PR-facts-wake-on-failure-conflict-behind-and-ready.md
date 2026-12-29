---
id: TASK-502.3
title: 'Merge stage reacts to PR facts: wake on failure, conflict, behind and ready'
status: To Do
assignee: []
created_date: '2026-12-27T00:02:33Z'
updated_date: '2026-12-27T00:03:14Z'
labels:
  - lifecycle
  - orchestration
dependencies:
  - TASK-502.2
parent_task_id: TASK-502
priority: high
type: feature
ordinal: 701000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The lifecycle plugin consumes the PR facts from the PR observer. In the Merge stage: a check going pending -> failed, the PR becoming not mergeable (conflicts), or falling behind its base wakes the PR Babysitter (or the lead if there is no babysitter) with one visible message that names the failing checks or the blocker; turning ready drives the existing merge-approved / merge card / auto-merge branches of settleMonitor without waiting for a thread to settle. The sidebar CI and Ready marks come from structured state, not from parsing the lead's title. This fixes the PR #262 case. Out of scope: auto-fixing CI.

Context:
Background: in task "Discuss hardens intent and scope" (PR #262) a CI check (pnpm check, lint) went pending -> failed in the Merge stage (lifecycle stage id monitor). The lifecycle plugin's refreshMergeReady (plugins/lifecycle/src/merge-ready.ts, called from settleMonitor in plugins/lifecycle/extensions/lifecycle.ts) only cleared ciPending; the sidebar icon changed but no thread was woken, and the lead kept telling the user "waiting on CI".

Principle (user decision, 2026-12-27): no per-input bandaids. Observed state changes are facts; when a fact changes, every downstream consumer reacts: thread titles, sidebar icons and badges, and a wake for the thread that owns the next step. One message per transition, no repeats while the state is unchanged.

Findings from an inventory of the code (2026-12-27):
- PR state is fetched by 3 to 4 observers: PullRequestOwner (apps/desktop/electron/pull-requests/pull-request-owner.ts, gh pr list every 10 min, open/draft/merged/closed only), the plugin's refreshMergeReady (gh pr view, only when the lead or babysitter settles), the babysitter model (every 10 min, costs tokens), and the lead before merging.
- Lifecycle state.json is read by 4 to 5 observers with three 60 s timers; TaskStateWatcher (apps/desktop/electron/workbench/task-state-watcher.ts) has an event but only the Intent tab uses it.
- Ready/CI is stored twice: in state.json (mergeReady, ciPending) and as text in the lead's title; the sidebar (apps/desktop/contracts/thread-groups.ts threadIndicator, stage-title.ts) parses the title.
- Reusable building blocks: AppStore.subscribeToSessionEvents, AppStore.subscribe/emit, deliverBackgroundInstruction (the one wake primitive), runExtensionCommand, per-session pi.events (PULL_REQUESTS_EVENT, pi-gui:parent-command), pi.sendMessage(..., { triggerTurn: true }).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A check going pending -> failed sends one wake message naming the check to the babysitter, or the lead when there is no babysitter
- [ ] #2 A PR becoming conflicting or behind its base sends one such wake message
- [ ] #3 Repeated observations of the same blocked state send nothing more
- [ ] #4 Turning ready triggers the merge flow without any thread settling first
- [ ] #5 Sidebar CI and Ready marks are driven by structured state
<!-- AC:END -->
