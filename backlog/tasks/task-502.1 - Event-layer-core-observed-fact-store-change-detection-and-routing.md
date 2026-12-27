---
id: TASK-502.1
title: 'Event layer core: observed-fact store, change detection and routing'
status: To Do
assignee: []
created_date: '2026-12-27T00:02:26Z'
labels:
  - lifecycle
  - orchestration
dependencies: []
parent_task_id: TASK-502
priority: high
type: feature
ordinal: 699000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Build the shared core in the desktop main process: typed facts keyed by task folder (or thread), each compared with its last value; a change produces one event with a de-duplication key so a transition is delivered once and never repeated while the value is unchanged (also across app restarts). Three outlets: (1) app state emit so sidebar icons and titles update, (2) a per-session pi.events push to the lifecycle plugin in the owning thread, (3) a wake of the thread that owns the next step through deliverBackgroundInstruction, with throttling. No input families are wired here beyond a test fact; later slices plug in.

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
- [ ] #1 Observers can publish a fact; an unchanged value produces no event
- [ ] #2 A changed value is delivered once to each outlet, and not again until it changes again, including across an app restart
- [ ] #3 A wake goes to the routed thread through the existing wake primitive and respects its queueing and turn gate
<!-- AC:END -->
