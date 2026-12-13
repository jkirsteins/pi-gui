---
id: TASK-146
title: >-
  Lifecycle silently stops engaging in task worktrees of a project that has
  OpenSpec
status: Done
assignee: []
created_date: '2026-12-06T20:10:12Z'
updated_date: '2026-12-06T21:43:55Z'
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
- [x] #1 The root cause is identified and recorded in this task's notes, with the evidence that confirms it
- [x] #2 A thread started in a task worktree of a project with openspec/config.yaml always runs under the lifecycle, including after the conditions that caused this failure
- [x] #3 A regression test reproduces the root cause and fails without the fix
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Root cause (found 2026-12-06): the lifecycle extension stopped loading at all. It was not place.active or the input handler.

Sequence (times UTC):
- 16:58 the running app ~/Downloads/pi-gui.app was built (app.asar mtime 17:58 local). It has no built-in lifecycle: Contents/Resources has no lifecycle folder, and app.asar contains no pi-gui-lifecycle. That build loaded the lifecycle only through the package entry "../../Projects/pi-gui/plugins/lifecycle" in ~/.pi/agent/settings.json.
- 18:14 commit d4294130 made the lifecycle a pi-gui built-in. PR #20 (bundle-lifecycle-plugin) said: "After merge, remove the plugins/lifecycle entry from packages in ~/.pi/agent/settings.json, or the plugin loads twice."
- 19:46:25 PR #20 merged (2182d37b).
- 19:48:20 the lead thread of that task (session 01a24c6e-5fb6-7427-8226-5a6ddc8d8793, worktree why-does-this-list-4a4ef0) filtered that entry out of ~/.pi/agent/settings.json, after copying it to /tmp/pi-settings.backup.json.
- From then on every new session in the running (old) app had neither the package nor the built-in, so the lifecycle loaded nowhere.

Evidence:
- Thread 01a24cfb (worktree implement-task-146-64d8d3, started 20:11) had none of the lifecycle's tools, prompt sections, backlog MCP server or bundled skills, while the other pi-gui built-ins were present. So the extension did not load.
- disabledBuiltinExtensions was not set in ui-state.json, so nothing was switched off.
- The post-cutoff worktrees with a .pi/task/state.json each also had a thread started before 19:48, which wrote it. Provider (anthropic vs claude-bridge) was a coincidence.

Resolution: fixed by the lifecycle being a pi-gui built-in (PR #20). Current builds load it whatever ~/.pi/agent/settings.json says; the running app has to be rebuilt from jk. The existing e2e test "a new thread has the bundled lifecycle tools, prompts and usage warning without any install" (apps/desktop/tests/core/extensions.spec.ts) uses settings with packages: [] and fails when the built-in is not registered, so it covers the root cause.

Not done, by the user's decision (2026-12-06): visible warnings when the lifecycle should apply but cannot (former AC #3). A draft (PR #33: unreadable assets, git failure, unreadable .pi/task/state.json) was closed unmerged as low impact now that the lifecycle is bundled. Its branch pi/implement-task-146-64d8d3 is kept on origin. Known small gap left open: an unreadable .pi/task/state.json is silently overwritten with stage discuss by the next lead message.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Root cause: the installed app predated the bundled lifecycle and the settings package entry it relied on was removed after PR #20 merged, so the lifecycle loaded nowhere. Fixed by the bundled built-in once the app is rebuilt from jk; covered by the existing e2e test for the bundled lifecycle with no packages installed. Visible failure warnings were dropped as low impact; PR #33 closed unmerged.
<!-- SECTION:FINAL_SUMMARY:END -->
