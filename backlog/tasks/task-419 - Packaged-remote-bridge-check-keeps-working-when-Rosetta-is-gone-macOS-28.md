---
id: TASK-419
title: Packaged remote-bridge check keeps working when Rosetta is gone (macOS 28)
status: To Do
assignee: []
created_date: '2026-12-16T10:10:31Z'
labels:
  - desktop
  - remote
  - macos
dependencies: []
priority: low
type: chore
ordinal: 510000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-360.4 (desktop remote bridge, epic TASK-360) added `apps/desktop/scripts/check-packaged-remote-bridge.mjs`. It packages pi-gui for arm64 and for x64, and runs the x64 copy under Rosetta to prove the universal `pi_remote_node.node` addon loads on Intel Macs. The user asked for that in TASK-360.4's acceptance criterion 3 ("macOS arm64 and x64").

On 2026-12-16 a re-run of this check made macOS 27 show "App Update Required: this version of pi-gui includes a component that will not open in macOS 28". The x64 test copy is also named pi-gui. Apple's article 102527 says Rosetta stops working for apps in macOS 28. On macOS 28 the Rosetta half of this check cannot run, so the check will fail on the developer's Mac.

The pi-gui the user runs is arm64 and does not use Rosetta. Its only x86_64-only files are the spare darwin-x64 prebuilds of node-pty and pi-tui, which load only on Intel Macs.

The user filed this so it is decided before macOS 28. Two ways to go:
- Skip the Rosetta run when Rosetta is not available, and prove the x86_64 slice another way (architecture and symbol checks, or an Intel test machine).
- Drop Intel Mac support for phone access, or for pi-gui as a whole. That is the user's decision.

Related tasks: TASK-360.4, TASK-360
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The packaged remote-bridge check passes on a Mac without Rosetta, while still proving the addon's x86_64 slice is present and valid, or Intel support is dropped by the user's decision and the check and docs say so
- [ ] #2 The check no longer launches an x86_64 copy of pi-gui when Rosetta is not available, so macOS shows no Rosetta warning for it
<!-- AC:END -->
