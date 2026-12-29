---
id: TASK-502.2
title: 'PR observer: one fetch for state, checks, mergeability and behind base'
status: To Do
assignee: []
created_date: '2026-12-27T00:02:29Z'
updated_date: '2026-12-27T00:03:04Z'
labels:
  - lifecycle
  - orchestration
dependencies:
  - TASK-502.1
parent_task_id: TASK-502
priority: high
type: feature
ordinal: 700000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Extend PullRequestOwner (apps/desktop/electron/pull-requests/pull-request-owner.ts) to fetch everything refreshMergeReady uses (state, isDraft, mergeable, mergeStateStatus, statusCheckRollup) and publish it as facts through the core. Poll faster while a check is pending or the task is in the Merge stage. Remove the plugin's own gh pr view in plugins/lifecycle/src/merge-ready.ts; the plugin reads the pushed fact instead. Depends on the core for publishing.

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
- [ ] #1 PR state, checks, mergeability and behind-base are fetched in one place and published as facts
- [ ] #2 The lifecycle plugin no longer runs its own gh pr view for merge readiness
- [ ] #3 While a check is pending the PR is re-checked faster than every 10 minutes
<!-- AC:END -->
