# Proposal

## Why

The lifecycle plugin that pi-gui ships runs every role and the design gate check on `claude-bridge/...` models (`plugins/lifecycle/roles.json`). That provider comes from the npm package `pi-claude-bridge`, which exists only when a user has installed it into their own pi agent dir. On a fresh install, or any profile without it, the lead cannot run the design gate ("model claude-bridge/... is not available"). Found on 2026-12-06 while verifying PR #30: an isolated profile only worked after copying the user's `~/.pi/agent/npm` into it. Backlog: TASK-158.

## What Changes

- pi-gui ships `pi-claude-bridge` (MIT), pinned to an exact version, and loads it in every thread, so `claude-bridge/...` models are in the model picker without the user installing anything.
- It ships the bridge's dependencies, including the JavaScript of Anthropic's Claude Agent SDK, but not the SDK's native `claude` binary (about 309 MB per platform). The bridge runs the `claude` that is installed on the machine, found on the app's `PATH`. A `pathToClaudeCodeExecutable` in the user's own `claude-bridge.json` still wins.
- If the user loads their own copy of `pi-claude-bridge` (any install: npm, git or a local path, global or project), that copy is used and the bundled one is not loaded.
- Settings > Extensions lists the bundled bridge as the built-in "Claude bridge" with the same app-wide switch as the other built-ins. Switched off, it is not loaded.
- At startup, while the bundled bridge is switched on, pi-gui runs `claude auth status`. When `claude` is missing or not logged in, a sidebar badge (like the MCP sign-in badge) opens Settings > Providers, where a notice says how to install Claude Code or run `claude auth login`, and a "Check again" button re-runs the check.

## Capabilities

### New Capabilities

- `bundled-claude-bridge`: the Claude bridge pi-gui ships: what it registers on a fresh profile, which `claude` it runs, how a user's own copy replaces it, its built-in switch, the Claude Code check with its badge and notice, and what the packaged app contains.

### Modified Capabilities

None.

## Impact

- `packages/pi-sdk-driver`: new exact dependency `pi-claude-bridge`. Both supervisors (sessions and the runtime used for the model picker and Settings) load it by path and drop it when the user's own copy is loaded or the built-in is switched off. New code for the Claude Code check.
- `patches/pi-claude-bridge@<version>.patch` (pnpm `patchedDependencies`): a one-line change so the bridge takes the `claude` path pi-gui found from an environment variable.
- `apps/desktop`: Settings > Extensions row, sidebar badge, Settings > Providers notice, IPC for the check state. `electron-builder.yml` leaves out the Agent SDK's native platform packages.
- App size grows by about 15 MB (Agent SDK JavaScript, `@modelcontextprotocol/sdk`, `cc-session-io`). pi and its other dependencies are already shipped.
- Licensing: the bridge is MIT. The Agent SDK's JavaScript is Anthropic's ("All rights reserved", subject to Anthropic's terms); the user chose to ship it. Its native binary is not shipped.
- Not covered: the terminal `pi` CLI does not get the bundled bridge. It is part of the pi-gui build.
