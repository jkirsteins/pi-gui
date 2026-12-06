---
id: TASK-146
title: >-
  Lifecycle silently stops engaging in task worktrees of a project that has
  OpenSpec
status: In Progress
assignee: []
created_date: '2026-12-06T20:10:12Z'
updated_date: '2026-12-06T20:45:50Z'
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
- [x] #3 When the lifecycle should apply but cannot (load failure, unreadable state, or similar), the thread and the user are told so visibly instead of the thread silently running without it
- [x] #4 A regression test reproduces the root cause and fails without the fix
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Root cause (found 2026-12-06): the lifecycle extension stopped loading at all. It was not place.active or the input handler.

Sequence (times UTC):
- 16:58 the running app ~/Downloads/pi-gui.app was built (app.asar mtime 17:58 local). It has no built-in lifecycle: Contents/Resources has no lifecycle folder, and app.asar contains no pi-gui-lifecycle. That build loaded the lifecycle only through the package entry "../../Projects/pi-gui/plugins/lifecycle" in ~/.pi/agent/settings.json.
- 18:14 commit d4294130 made the lifecycle a pi-gui built-in. PR #20 (bundle-lifecycle-plugin) said: "After merge, remove the plugins/lifecycle entry from packages in ~/.pi/agent/settings.json, or the plugin loads twice."
- 19:46:25 PR #20 merged (2182d37b).
- 19:48:20 the lead thread of that task (session 01a24c6e-5fb6-7427-8226-5a6ddc8d8793, worktree why-does-this-list-4a4ef0) ran a node one-liner that filtered that entry out of ~/.pi/agent/settings.json, after copying it to /tmp/pi-settings.backup.json. settings.json mtime is 20:48 local, and the backup still lists the entry.
- From then on every new session in the running app had neither the package nor the built-in, so the lifecycle loaded nowhere.

Evidence that confirms it:
- This thread (session 01a24cfb, worktree implement-task-146-64d8d3, started 20:11) has none of the lifecycle's tools (ask_user, check_gate, set_stage, backlog_init), none of its prompt sections, no backlog MCP server although the project has backlog/, and no bundled skills from Resources/lifecycle, while the other built-ins (thread orchestration, scheduled tasks) are present. So the extension did not load; it is not a place/role problem.
- disabledBuiltinExtensions is not set in ~/Library/Application Support/pi/ui-state.json, so nothing was switched off.
- The four post-cutoff worktrees that do have .pi/task/state.json each also had a thread started before 19:48 (e.g. can-we-move-these-e3e470 at 19:36, this-shows-only-th-4494ef at 19:44), which wrote the state file. Provider (anthropic vs claude-bridge) is a coincidence.
- The many pi-gui-session-ext-scope-* sessions in ~/.pi/agent/sessions at 19:30-19:42 come from packages/pi-sdk-driver/test/session-extension-provider-scope.test.mts, which uses a temporary agent dir for settings; they did not touch the real settings.json.

Why it was silent: nothing outside the plugin checks that the lifecycle is running where it should, and the plugin cannot report its own absence.

Fix: OpenSpec change lifecycle-reports-failures (branch pi/implement-task-146-64d8d3). The e2e test 'a thread in a task worktree of an OpenSpec project runs under the lifecycle with no package installed' (apps/desktop/tests/core/extensions.spec.ts) reproduces the root cause: with the lifecycle built-in removed from main.ts it fails because set_stage is missing, as in the affected threads. The plugin now warns in the thread, dock and system prompt when its files cannot be read, git fails in an OpenSpec task worktree, or .pi/task/state.json is unreadable (plugins/lifecycle/test/failures.test.ts). Per the user, nothing outside the plugin checks for a switched-off lifecycle.
<!-- SECTION:NOTES:END -->
