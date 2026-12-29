---
id: TASK-550
title: >-
  thread-pause "quit now during the wait" e2e fails under high machine load (5 s
  exit limit hit by Chromium teardown)
status: To Do
assignee: []
created_date: '2026-12-29T19:07:33Z'
labels:
  - flaky-test
  - quit
  - thread-pause
dependencies: []
priority: medium
type: bug
ordinal: 766000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Problem: apps/desktop/tests/core/thread-pause.spec.ts "quit now during the wait leaves the tree paused and cut off" (around line 1205) requires the OS process to exit within 5 s of clicking Quit now. At load average 490-880 it failed 10/10 on a clean jk copy (f10dfa842) and 9/10 on PR #177. It passes at load around 100-300. This blocks lifecycle gates on a busy machine.

Measured (PR #177 investigation, instrumentation removed): pi-gui's quit work ends in under 1 s (drafts +45 ms, runtimes gone +220 ms, persistence flushed and node 'exit' at +975 ms). The OS process exits at about +5.6 s, so about 4.6 s is Electron/Chromium teardown after node has exited, under CPU starvation. No app code runs in that window.

Proposal (not binding): measure the requirement at will-quit / node exit instead of OS process exit, or make shutdown cheaper. Keep the user-facing requirement that the quit is quick.

Source: PR #177 (change resume-only-interrupted-threads), monitor gate failure.
<!-- SECTION:DESCRIPTION:END -->
