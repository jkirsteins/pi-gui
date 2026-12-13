---
id: TASK-179
title: >-
  Windows: Claude Code check, project action runs and test scripts work with
  .cmd shims
status: To Do
assignee: []
created_date: '2026-12-06T22:48:25Z'
updated_date: '2026-12-13T17:45:20Z'
labels: []
dependencies:
  - TASK-158
references:
  - https://github.com/jkirsteins/pi-gui/pull/34
priority: medium
type: bug
ordinal: 177000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR #34 (bundle-claude-bridge, TASK-158). On Windows, a shipped target, an npm-installed Claude Code is `claude.cmd`. Since the CVE-2024-27980 fix, Node refuses to `execFile` a `.cmd` file without a shell (EINVAL). So the startup `claude auth status` check (apps/desktop/electron/claude-code/claude-code-check.ts) would report `failed` and show the badge, and the bundled bridge would get a `.cmd` path it may not be able to spawn. Separately, `parseLoggedIn` requires stdout to be pure JSON, so any extra stdout line turns a logged-in user into `failed`.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 On Windows with an npm-installed claude.cmd, the check reports logged in or logged out correctly
- [ ] #2 On Windows the bundled bridge can launch the claude it was pointed at
- [ ] #3 A claude auth status output with extra lines around the JSON is still read correctly, covered by a unit test
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Merged into this task in the 2026-12-13 backlog trim (the merged tasks are archived; their full text follows so nothing is lost):

### TASK-287: Project actions: verify script runs on Windows (tree kill, environment, cross-spawn)
TASK-283 (project actions) ships a Windows path for script runs with no automated check, agreed by the user on 2026-12-09: Stop uses `taskkill /T`, then `taskkill /F` after 5 s; commands start through cross-spawn; the login-shell environment read is skipped on Windows. Core desktop tests run only on macOS and Linux, and Windows CI only packages. Verify it end to end on a Windows machine with the testing-windows-desktop skill, and fix what fails.

Acceptance criteria of TASK-287:
- [ ] #1 On Windows, a discovered package.json script starts from the project Run menu and streams its output in the run view
- [ ] #2 On Windows, Stop ends the script and its child processes, and the run shows as stopped

### TASK-313: Electron install check guard tests may fail on Windows when pnpm is only a .cmd shim
Review NOTE from PR #80 (TASK-310). scripts/electron-install.test.mjs calls spawnSync("pnpm", ...) twice. On Windows, where pnpm is often only a pnpm.cmd shim, spawnSync without a shell cannot run it, so a local `pnpm check` / `test:guards` could fail. Reasoned from Node's Windows spawn rules, not run; GitHub Actions does not run on the fork, so Windows is unverified. Fix: spawn with shell on win32, or run pnpm's Node CLI entrypoint (process.env.npm_execpath).
<!-- SECTION:NOTES:END -->
