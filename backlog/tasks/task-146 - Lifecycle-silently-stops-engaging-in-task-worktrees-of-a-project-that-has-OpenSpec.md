---
id: TASK-146
title: >-
  Lifecycle silently stops engaging in task worktrees of a project that has
  OpenSpec
status: To Do
assignee: []
created_date: '2026-12-06T20:10:12Z'
updated_date: '2026-12-06T21:25:22Z'
labels:
  - lifecycle
  - plugin
dependencies: []
references:
  - plugins/lifecycle/extensions/lifecycle.ts
  - apps/desktop/electron/extensions/lifecycle-builtin.ts
priority: high
type: bug
ordinal: 146000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: in a project with OpenSpec, a thread in a task worktree must run under the lifecycle (stages, edit guard, OpenSpec change as the contract). On 2026-12-06 it stopped doing so without any sign, and an agent implemented a change straight in code, skipping OpenSpec and leaving openspec/specs/user-questions/spec.md stale (commit 44a1587b, thread 'Agent Question Lacks Context', worktree .../worktrees/pi-gui/this-is-a-legibili-b99474).

Evidence from ~/.pi/agent/sessions: every pi-gui worktree thread started before about 19:52 UTC has the 'Lifecycle: role ...' announcement and a .pi/task/state.json; none started after has the announcement, even though each worktree has openspec/config.yaml. Some post-cutoff worktrees do have a .pi/task/state.json (this-shows-only-th-4494ef, vercel-lost-auth-s-ae35d2, can-we-move-these-e3e470, can-we-add-an-esti-af1955; those threads used only provider anthropic) and others do not (this-is-a-legibili-b99474, if-we-re-using-ope-37c9b7, do-we-have-a-backl-cdea87, we-had-an-agent-im-262744; provider claude-bridge). The 'this-is-a-legibili' thread made 10 edit calls in stage discuss that the edit guard (tool_call handler in lifecycle.ts) should have refused; none were refused. The app process (~/Downloads/pi-gui.app, build 17:58 local, running since 18:01 local) did not change in between, so this is not a newly merged code change. All affected threads used provider anthropic or claude-bridge; earlier working threads used the same providers.

Not yet known: whether the extension stopped loading, place.active became false, or the input handler stopped assigning the lead role. Related: TASK-115 (marker for threads running without the lifecycle).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The root cause is identified and recorded in this task's notes, with the evidence that confirms it
- [ ] #2 A thread started in a task worktree of a project with openspec/config.yaml always runs under the lifecycle, including after the conditions that caused this failure
- [ ] #3 When the lifecycle should apply but cannot (load failure, unreadable state, or similar), the thread and the user are told so visibly instead of the thread silently running without it
- [ ] #4 A regression test reproduces the root cause and fails without the fix
- [ ] #5 A thread with earlier turns that first meets the lifecycle (for example after a relaunch) is not silently restarted at stage discuss: it is told it ran without the lifecycle and the user decides how to continue
- [ ] #6 A thread that has a parent thread is never made a task lead by a plain message, even when it has no saved role
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
## Root cause (investigation, 2026-12-06)

The lifecycle extension was not loaded at all in threads started after 19:48:20 UTC. It was not place.active=false and not the input handler.

The running app (~/Downloads/pi-gui.app, app.asar built 17:58 local) predates PR #20 (bundle-lifecycle-plugin, merge 2182d37b at 19:46:25 UTC). That build has no pi-gui-lifecycle built-in: its out/main/main.js has no "pi-gui-lifecycle", "Task lifecycle" or "set_stage", and Contents/Resources has no lifecycle/ folder. In that build the lifecycle came only from the pi package entry "../../Projects/pi-gui/plugins/lifecycle" in `packages` of ~/.pi/agent/settings.json.

At 19:48:20 UTC the lead thread of "Bundle lifecycle" (session 01a24c6e-5fb6-7427-8226-5a6ddc8d8793, worktree why-does-this-list-4a4ef0) removed that entry. The user asked for it ("I literally only needed you to clean up the plugins/lifecycle. I am going to rebuild and relaunch."). The lead had warned at 19:47:43 that removing it would switch the lifecycle off until a build from jk was installed. The app was not rebuilt or relaunched, so every new session from then on loaded pi's settings without the plugin. Sessions that were already running kept their loaded copy.

## Evidence

- ~/.pi/agent/settings.json mtime is 20:48 local (19:48 UTC). Its `packages` now holds only npm:pi-claude-bridge@0.13.2. The lead's backup /tmp/pi-settings.backup.json (20:48) still lists "../../Projects/pi-gui/plugins/lifecycle" as well.
- The bash call that rewrote settings.json is at 19:48:20 UTC in the 2026-12-06T17-37-11-606Z session file of why-does-this-list-4a4ef0.
- Every pi-gui worktree session from 19:25 to 19:45:01 UTC has a lifecycle-role custom entry and a lifecycle announcement. Its first system prompt lists mcp__backlog, which only the lifecycle registers in session_start, and several sessions call ask_user, check_gate or set_stage. Every session from 19:52:21 on (11 so far, including this-is-a-legibili-b99474 and the implement-task-146 thread) has no lifecycle-role entry, no announcement and no mcp__backlog. So session_start never ran, which means the extension was absent rather than inactive.
- The provider (anthropic/claude-bridge) and the app process are the same before and after the cutoff. ui-state.json has no disabled extensions (extensionFlagsByWorkspace/BySession are empty). Neither the primary checkout nor the b99474 worktree has a .pi/settings.json. b99474 has openspec/config.yaml, so locate() would have returned active=true.

## Answers to the open questions

1. The extension was not loaded in sessions after the cutoff. Its package entry was removed from the user's pi settings while the running app had no built-in to replace it. No pi-gui setting or Extensions-page toggle was involved.
2. Nothing else changed. place.active and the input handler never ran, because the extension's handlers were never registered.
3. The edit guard is a tool_call handler of the same extension, so it was never registered and nothing could refuse the edits. stateOf() defaulting to discuss never came into play.

## Fix direction

- Immediate: relaunch from a build of jk (which has the built-in and Resources/lifecycle), or restore the settings entry until then.
- AC #3: the failure is silent because nothing checks that the lifecycle is present. pi-gui (main or driver), not the plugin, should check at session start whether the cwd is a task worktree with openspec/config.yaml but no lifecycle extension loaded, under either name (built-in <inline:pi-gui-lifecycle> or a package). If so it should warn visibly in the thread and the dock. The plugin cannot warn about its own absence. The same check covers the built-in being switched off in Settings (disabledBuiltinExtensions), which fails the same silent way.
- AC #4: a regression test can start a session in a task-worktree fixture with openspec/config.yaml and no lifecycle loaded (no package entry, built-in absent or disabled), then assert that the warning appears. Today it does not.

## Follow-up: the state.json and provider split (checked after a334588c)

The split does not change the root cause. Both halves follow from where each thread came from.

**The state files in 4494ef, ae35d2, e3e470 and af1955 were written by the lifecycle, but in older lead threads that loaded it before 19:48:20 UTC.** Each of these worktrees has a lead session started before the cutoff (18:27, 18:06, 19:36 and 18:00 UTC). Each lead has a lifecycle-role lead entry and still has the plugin in memory. Each state.json was created (birth time) before the cutoff: 18:27:38, 18:06:37, 19:36:23 and 18:00:39. The last write after the cutoff matches a set_stage result in that pre-cutoff lead to the second:

- 4494ef: mtime 19:54:06, set_stage review at 19:54:05/06
- ae35d2: mtime 19:55:01, set_stage build returned at 19:55:01 (called 19:45:06, then waited for design approval)
- e3e470: mtime 19:55:51, set_stage build returned at 19:55:51
- af1955: mtime 19:58:34, set_stage review at 19:58:33/34

The post-cutoff threads in those worktrees did not write the files. They are worker children those leads created with create_child_thread: 4494ef reviewer at 19:54:11, ae35d2 implementer at 19:55:22, e3e470 implementer at 19:56:02, af1955 reviewer at 19:58:41. All four have no lifecycle-role entry. They ran without the lifecycle while their leads still had it. The four worktrees without a state.json have only post-cutoff threads, and these are user-started. So no lead with the plugin loaded ever ran there.

**The provider split is a symptom, not a cause.** The "anthropic only" threads are exactly those worker children. A new thread starts on anthropic/claude-opus-5-5 high. Before the cutoff, the lifecycle's input handler then switched a worker to its roles.json model, in the same millisecond as it wrote the lifecycle-role entry:

- 4494ef implementer at 19:44:34.450-.451: claude-bridge/claude-sonnet-5-5, medium
- af1955 implementer at 19:44:24.461: same switch

After the cutoff no handler ran, so the children stayed on anthropic/claude-opus-5-5 high. That ignores their briefs; for example, e3e470's "Effort: medium" implementer ran at high. The claude-bridge threads are user-started. The app switches them to the default provider in settings.json (claude-bridge) about 60 ms after creation, before any message and with no role entry. For example, b99474 switched at 19:52:22.232. That happens with or without the lifecycle.

Side effect worth noting for the fix: an active lead keeps the lifecycle for its whole session, but every thread it creates is built from current settings. One task can therefore run partly with and partly without the lifecycle. Here the implementers and reviewers of four tasks ran without role prompts, model or effort, which is another reason for the visible warning in AC #3.

## Follow-up: the lifecycle reappeared in we-had-an-agent-im-262744 (session 01a24cf4) at 21:22:58 UTC

The app was restarted on a new build, which matches the root cause.

- ~/Downloads/pi-gui.app was rebuilt: app.asar and the new Contents/Resources/lifecycle folder are both dated 20:49:42 UTC. The new main.js contains "pi-gui-lifecycle", unlike the 17:58 build. The latest jk commit before that time is 46a19a27 (20:47:52 UTC), which includes PR #20 (merge 2182d37b).
- The main pi-gui process (pid 50988) started at 21:21:29 UTC. The app was relaunched.
- ~/.pi/agent/settings.json has not changed since 19:48:20 UTC, and its packages still list only npm:pi-claude-bridge. The lifecycle now comes from the bundled built-in, not from the package entry.
- Session 01a24cf4 has user messages at 20:23, 20:55, 21:07 and 21:14 UTC with no lifecycle-role entry. The next user message ("approve") came at 21:22:59. In the same second the input handler wrote lifecycle-role lead (21:22:58.501) and created .pi/task/state.json (birth 21:22:58, stage discuss). The system prompt then listed mcp__backlog for the first time, and the announcement said "stage Discuss". set_stage then moved the stage to design and build within about 80 s (state.json mtime 21:24:21).

This confirms the earlier conclusion: the silent period from 19:48:20 to 21:21:29 UTC was the plugin being absent from the running app. When pi-gui relaunched with the built-in, sessions that were reopened loaded it, and the role was assigned on the next input.

Two side effects to cover in the fix:
- A thread restored after a relaunch gets the lifecycle in the middle of a task, starting in stage discuss, whatever it had already done. Here the lead had already run a whole change (implementer report, review rounds) without the lifecycle.
- A worker child created while the lifecycle was missing has no lifecycle-role entry, so on its next input after the relaunch it is assigned lead. The investigator child of this task (session 01a24cfa, created 20:10:38 UTC without a Role: header) now reports "role Lead, stage Build" for TASK-115, a task it does not lead. nextAssignment should not make a thread lead when it has a parent or when earlier turns exist.
<!-- SECTION:NOTES:END -->
