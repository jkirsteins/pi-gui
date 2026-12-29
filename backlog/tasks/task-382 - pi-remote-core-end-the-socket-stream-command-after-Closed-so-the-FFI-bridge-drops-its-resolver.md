---
id: TASK-382
title: >-
  pi-remote-core: end the socket stream command after Closed so the FFI bridge
  drops its resolver
status: Done
assignee: []
created_date: '2026-12-14T14:53:33Z'
updated_date: '2026-12-25T22:17:58Z'
labels:
  - remote
  - rust
  - review-note
dependencies: []
parent_task_id: TASK-473
priority: low
type: enhancement
ordinal: 463000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #137 (TASK-360.7, change remote-client-core). crates/pi-remote-core/src/connection.rs (around line 89) leaves each socket stream request registered after the shell reports Closed. The connection counter makes stale events harmless, but the Crux bridge keeps the Many resolver and the command keeps waiting for more events, once per connection attempt. Over many reconnects this grows memory. End the stream after Closed (or give up the resolver) and add a test that the bridge holds no resolver for a closed connection.

Related tasks: TASK-360.7 (source, PR #137), TASK-360 (epic).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After a socket stream reports Closed, the core's command for it ends and the FFI bridge holds no resolver for it, shown by a test that reconnects many times
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: end-socket-stream-after-closed
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #253: https://github.com/jkirsteins/pi-gui/pull/253
<!-- SECTION:FINAL_SUMMARY:END -->
