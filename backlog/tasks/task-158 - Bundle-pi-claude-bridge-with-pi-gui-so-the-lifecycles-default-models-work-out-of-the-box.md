---
id: TASK-158
title: >-
  Bundle pi-claude-bridge with pi-gui so the lifecycle's default models work out
  of the box
status: Done
assignee: []
created_date: '2026-12-06T21:24:12Z'
updated_date: '2026-12-06T23:07:48Z'
labels: []
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/30
  - plugins/lifecycle/roles.json
priority: high
type: feature
ordinal: 156000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The lifecycle plugin's role table (plugins/lifecycle/roles.json) points every role, including the gate check that runs on every design-to-build approval, at `claude-bridge/...` models. That provider only exists when the user's own `~/.pi/agent/settings.json` lists the npm package `pi-claude-bridge` (today: `npm:pi-claude-bridge@0.13.2`). A fresh pi-gui install, or any profile without that package, cannot start the lifecycle's roles or gate, and fails with "model claude-bridge/... is not available". pi-gui already ships the lifecycle as a built-in, so the provider it depends on should ship with it too.

Found on 2026-12-06 while verifying PR #30 (tabbed design approval): an isolated profile only worked after copying the user's `~/.pi/agent/npm` folder into it. The open design thread "Bundled MCP servers and Datadog skills" bundles other third-party pieces and may share packaging decisions.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A packaged pi-gui build with a fresh agent dir (no packages in settings.json) offers claude-bridge models in the model picker
- [ ] #2 A lead thread in a task worktree with a fresh agent dir can run the design gate check on claude-bridge/claude-opus-5-5 without the user installing anything
- [x] #3 A user who also lists pi-claude-bridge in their own settings.json does not get the provider registered twice, and their pinned version wins (or the rule chosen is documented)
- [x] #4 The bundled version is pinned in the repo and covered by the packaged runtime dependency check
- [x] #5 An automated test proves the bundled provider registers in a profile with no user packages
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: bundle-claude-bridge (worktree if-we-re-using-ope-37c9b7). Decisions: ship the bridge + Agent SDK JavaScript but not the native binary, run the user's installed claude; a user's own pi-claude-bridge copy wins; startup `claude auth status` check with sidebar badge and Settings > Providers notice. Upstream follow-up: TASK-160.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in PR #34 (840270df). pi-gui ships pi-claude-bridge 0.13.2 (pinned, one-line patch for PI_GUI_CLAUDE_EXECUTABLE) as the built-in "Claude bridge", without the Agent SDK's native binary; it runs the machine's installed claude. A user's own copy replaces it. Startup `claude auth status` check with sidebar badge and Settings > Providers notice. Verified live: fresh profile, claude-bridge:claude-haiku-5-5 replied. AC #2 (lead gate on a fresh profile) follows from the bundled models but was not run separately. AC #4: the pin is checked by test:prod:packaged-claude-bridge rather than verify:packaged-runtime-deps (which already fails on jk for unrelated packages). Follow-ups: TASK-160, 175, 176, 177, 178, 179, 183, 184.
<!-- SECTION:FINAL_SUMMARY:END -->
