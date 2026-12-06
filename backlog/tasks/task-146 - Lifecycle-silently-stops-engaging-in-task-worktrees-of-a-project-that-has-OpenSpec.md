---
id: TASK-146
title: >-
  Lifecycle silently stops engaging in task worktrees of a project that has
  OpenSpec
status: To Do
assignee: []
created_date: '2026-12-06T20:10:12Z'
updated_date: '2026-12-06T20:12:38Z'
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
<!-- SECTION:NOTES:END -->
