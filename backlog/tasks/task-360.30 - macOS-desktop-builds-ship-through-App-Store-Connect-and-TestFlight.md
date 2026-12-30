---
id: TASK-360.30
title: macOS desktop builds ship through App Store Connect and TestFlight
status: To Do
assignee: []
created_date: '2026-12-16T23:22:29Z'
updated_date: '2026-12-16T23:30:44Z'
labels:
  - desktop
  - macos
  - release
dependencies:
  - TASK-360.10
parent_task_id: TASK-360
priority: medium
type: feature
ordinal: 543000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The user asked on 2026-12-16 to set up the macOS desktop build through App Store Connect and TestFlight, the same way the iOS app (PadPi, TASK-360.10) ships. Today the macOS desktop app ships outside the App Store: `apps/desktop/electron-builder.yml` builds a Developer ID signed, hardened-runtime, notarized dmg and zip, and `.github/workflows/release.yml` builds it on GitHub Actions with signing secrets. The user installs it by hand (`apps/desktop/release/mac-arm64/pi-gui.app`).

Known facts to settle first:
- **App Sandbox:** apps on the Mac App Store, and Mac TestFlight builds headed there, must run in the App Sandbox. pi-gui runs shells and agents, spawns child processes (node-pty, the pi runtime, MCP servers, git, gh, cargo), reads and writes any project folder, and loads native addons, including the phone bridge. Much of that does not work in the sandbox. Check what works, and record the decision with the user: what the sandboxed build can do, or whether Mac TestFlight is used only for internal testing.
- **Bundle id and app record:** the desktop's appId is `com.pi-gui.desktop`, a domain the publisher does not own. The iOS app uses `me.kirsteins.pi` (app record "PadPi", app id 6848133447, team FN5YR78T7X). The user decides the macOS bundle id, and whether the Mac app joins the PadPi record (universal purchase) or gets its own.
- **Signing and upload:** reuse the App Store Connect API setup of TASK-360.10: key 3VV9UBJX9L, issuer 7c4a2934-306b-4167-b087-30af3e9dea1c, `~/Projects/claude-toolkit/skills/appstore`, and the local one-command upload pattern from `~/Projects/ragetetris/tools/ios/testflight.sh`. Electron needs the `mas` target, Mac App Distribution and installer certificates, and a provisioning profile.
- **Existing channel:** keep the Developer ID dmg/zip release working unless the user decides otherwise.

Moved into the TASK-360 epic on 2026-12-17 at the user's request (it replaces TASK-432). It waits on TASK-360.10 (TestFlight pipeline for PadPi) and nothing in the epic waits on it, so it never delays the iOS App Store release.

Out of scope unless the user says so: CI for this (TASK-367 holds CI work), Windows and Linux.

Related tasks: TASK-360.10, TASK-360.14, TASK-367, TASK-419, TASK-102
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 What pi-gui can and cannot do inside the App Sandbox is tested and written down, and the user's decision on how the Mac TestFlight build handles it is recorded
- [ ] #2 The macOS bundle id and App Store Connect app record are chosen by the user and set up
- [ ] #3 One local command builds, signs and uploads a macOS pi-gui build to TestFlight, with signing material and API keys kept outside the repository
- [ ] #4 The user installs that build on their Mac from TestFlight and it starts
- [ ] #5 The existing Developer ID signed and notarized dmg/zip release still builds
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Closed as duplicates: TASK-432

Dropped from the epic workflow by the user on 2026-12-17; kept in the backlog for later.
<!-- SECTION:NOTES:END -->
