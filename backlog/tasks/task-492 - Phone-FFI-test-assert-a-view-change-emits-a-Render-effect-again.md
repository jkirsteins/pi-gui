---
id: TASK-492
title: 'Phone FFI test: assert a view change emits a Render effect again'
status: To Do
assignee: []
created_date: '2026-12-26T08:47:19Z'
labels:
  - ios
  - remote
  - testing
dependencies: []
priority: low
type: chore
ordinal: 681000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From review of PR #264 (TASK-473.5, retire phone demo mode). The FFI test rewrite in crates/pi-remote-core/tests/ffi.rs dropped the only direct check that a view change emits a bincode Render effect; it now reads core.view() directly. iOS publishes the next view on .render (apps/ios/Pi/Shell/CoreShell.swift:74). Restore it by checking after_load for EffectFfi::Render with the existing stored-credentials fixture.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The FFI test asserts that a view change emits EffectFfi::Render
<!-- AC:END -->
