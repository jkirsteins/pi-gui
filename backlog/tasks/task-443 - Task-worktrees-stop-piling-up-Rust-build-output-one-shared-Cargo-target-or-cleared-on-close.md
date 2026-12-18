---
id: TASK-443
title: >-
  Task worktrees stop piling up Rust build output (one shared Cargo target, or
  cleared on close)
status: To Do
assignee: []
created_date: '2026-12-18T07:52:41Z'
labels:
  - tooling
  - rust
  - worktrees
  - disk
dependencies: []
priority: high
type: chore
ordinal: 586000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
On 2026-12-18 the developer's Mac ran out of disk space (330 MB free of 926 GB) and Rust builds in the TASK-360 epic failed with "No space left on device". Each pi-gui task worktree builds its own Rust `target/` folder: 2.5 to 21 GB each, about 150 GB across the merged TASK-360 subtasks alone. That happened because the repo is now a Cargo workspace (`crates/`, the iOS core, the desktop addon) and every subtask gets a new worktree. There were also 273 task worktrees on disk.

As a one-off, the user had the merged subtasks' `target/` folders cleared and 224 merged, archived worktrees removed. This task stops it from coming back.

Options to decide in design:
- **One shared Cargo build folder** for all worktrees of this repo (`CARGO_TARGET_DIR`, or `build.target-dir` in a repo-level `.cargo/config.toml`, pointing to one folder outside the worktrees). Cargo locks the folder, so concurrent builds from different worktrees wait on each other but reuse each other's compiled dependencies. Check how this interacts with the iOS build (`apps/ios/scripts/ios.mjs`, BoltFFI and the per-target builds), the desktop addon build (`apps/desktop/scripts/build-remote-addon.mjs`), and Xcode Cloud's `ci_post_clone.sh`.
- **Clear `target/` when a task closes or its thread is archived.**
- **Both.**

Related: TASK-29 (automatic worktree and branch cleanup when a task closes) covers removing whole worktrees. This task is about build output, which grows while a worktree still exists.

Related tasks: TASK-29, TASK-360, TASK-360.11
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Building the Rust workspace in a new task worktree does not create a new multi-GB target folder per worktree, or its build output is removed when the task closes or its thread is archived
- [ ] #2 Rust builds from two worktrees at the same time still succeed
- [ ] #3 The iOS build, the desktop addon build and the Xcode Cloud build still work
- [ ] #4 The disk used by Rust build output across all worktrees is measured before and after and recorded
<!-- AC:END -->
