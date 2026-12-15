---
id: TASK-360.4
title: Desktop remote bridge keeps pi-gui connected to the relay
status: Done
assignee: []
created_date: '2026-12-13T00:07:25Z'
updated_date: '2026-12-15T09:51:32Z'
labels:
  - remote
  - desktop
  - rust
dependencies:
  - TASK-360.2
  - TASK-360.3
parent_task_id: TASK-360
priority: medium
type: feature
ordinal: 424000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The desktop must hold the encrypted channel to paired phones without putting networking and crypto into Electron main or the renderer. The repository rules ask to keep the renderer/main/preload boundary tight, and the user wants Rust to grow inside pi-gui. So the shared protocol crate runs as a napi-rs addon in its own Electron utility process, like pi-gui's existing runtime processes, and main talks to it over a narrow interface.

Needs: the protocol crate (encrypted channel) and the relay (local dev instance for tests). Provides: a desktop endpoint that the remote API and pairing subtasks build on.

Part of TASK-360 (read its "Confirmed decisions" before starting).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With phone access on, the desktop connects to the configured relay and reconnects with backoff after network loss, relay redeploys and sleep/wake, without user action
- [ ] #2 With phone access off, the bridge process is not running and no relay connection remains
- [ ] #3 The addon builds and loads in packaged pi-gui for macOS (arm64 and x64), and a packaged-app smoke test proves it loads on macOS; Windows and Linux builds are out of scope, so phone access is macOS-only for now
- [ ] #4 A crash of the bridge process is shown in the app, does not affect threads or windows, and turning phone access on again or restarting recovers
- [ ] #5 An automated test runs the desktop against a local relay with a Rust test phone and proves an encrypted round trip
- [ ] #6 The renderer gains no Node or network capability, and the repository architecture checks pass
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
From TASK-360.2 review (PR #136): in the protocol crate, a responder `Accepted` result does not prove the phone is live, because a recorded reconnect first message can be replayed to a fresh responder. Show a phone as connected only after its first transport frame decrypts. See crates/pi-remote-protocol/README.md.

OpenSpec change: desktop-remote-bridge
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #148: https://github.com/jkirsteins/pi-gui/pull/148
<!-- SECTION:FINAL_SUMMARY:END -->
