---
id: TASK-360.1
title: 'Remote foundation: Rust workspace and the risky building blocks proven'
status: Done
assignee: []
created_date: '2026-12-13T00:07:18Z'
updated_date: '2026-12-14T10:55:59Z'
labels:
  - remote
  - rust
  - ios
  - relay
dependencies: []
parent_task_id: TASK-360
priority: medium
type: task
ordinal: 421000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Every later subtask builds on Rust crates, a Cloudflare relay and an iOS app, and none of them exist in the repository yet. Before building on them, the assumptions the whole epic rests on must be proven with real runs, and the confirmed decisions must be written down where later workers find them.

Assumptions to prove: (a) a Crux 0.20 core with BoltFFI Swift bindings builds from the command line and runs in the iOS simulator with the installed Xcode; (b) a napi-rs addon loads in an Electron utility process inside a packaged macOS pi-gui build; (c) a SQLite-backed Durable Object using WebSocket Hibernation relays frames between two clients and notices a disconnect, on the Workers Free plan; (d) a Worker sends a real APNs sandbox push with fetch and an ES256 JWT; (e) a Noise handshake between two Rust peers succeeds through that relay.

Part of TASK-360 (read its "Confirmed decisions" before starting).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A root Cargo workspace with a placeholder pi-remote-protocol crate exists, and cargo fmt --check, cargo clippy with warnings denied, and cargo test pass locally through one documented command (no CI in this epic)
- [ ] #2 Each of the five assumptions (a) to (e) has a recorded result with versions and the commands that were run, in a remote architecture doc under docs/
- [ ] #3 The remote architecture doc records every confirmed decision of the parent epic and the repository layout for crates, relay and iOS app, and docs/architecture.md links to it
- [ ] #4 If an assumption fails, the doc names the replacement and the user agreed to it before this task closes
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Picked up as Spec task, OpenSpec change `remote-foundation`. Decisions: hybrid proof model (spikes committed; checks re-run (a), (b), (c)/(e) against local Workers runtime; deployed Free-plan run and real APNs sandbox push run once with evidence in the doc; gates need no cloud login, APNs key or deploy). APNs: simulator push, key J8ZGU3RXT4, team FN5YR78T7X, one App ID registration approved; stop if APNs rejects the key. Cloudflare: account is on Workers Free; deploy spike Worker pi-remote-spike + its DO through the Cloudflare MCP tools only, touch nothing else.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #128: https://github.com/jkirsteins/pi-gui/pull/128
<!-- SECTION:FINAL_SUMMARY:END -->
