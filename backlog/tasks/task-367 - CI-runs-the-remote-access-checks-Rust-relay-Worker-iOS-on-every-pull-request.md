---
id: TASK-367
title: >-
  CI runs the remote-access checks (Rust, relay Worker, iOS) on every pull
  request
status: To Do
assignee: []
created_date: '2026-12-13T19:32:00Z'
labels:
  - ci
  - remote
  - ios
dependencies: []
priority: low
type: chore
ordinal: 443000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The iOS companion epic (TASK-360) adds a Rust Cargo workspace (protocol crate, Crux client core, napi-rs desktop addon), a Cloudflare relay Worker with tests in the Workers runtime, and a SwiftUI iOS app. The user decided on 2026-12-13 that no CI work happens inside that epic: each check runs locally through documented commands, and no non-macOS builds are made. This task holds the CI work that was taken out, so it can be picked up later without re-deciding scope.

Work taken out of the epic: cargo fmt/clippy/test on every pull request (from TASK-360.1, .2, .7), relay Worker tests in CI (TASK-360.3), iOS simulator build and tests on a macOS runner (TASK-360.8), and a CI workflow that uploads an iOS build to TestFlight on an iOS release tag, with signing material in CI secrets (TASK-360.10). Building the desktop addon for Windows and Linux is not part of this task.

Related tasks: TASK-360, TASK-360.1, TASK-360.2, TASK-360.3, TASK-360.7, TASK-360.8, TASK-360.10
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Every pull request runs cargo fmt --check, cargo clippy with warnings denied and cargo test for the remote Cargo workspace
- [ ] #2 Every pull request runs the relay Worker tests in the Workers runtime
- [ ] #3 Every pull request builds the iOS app for the simulator and runs its tests on a macOS runner
<!-- AC:END -->
