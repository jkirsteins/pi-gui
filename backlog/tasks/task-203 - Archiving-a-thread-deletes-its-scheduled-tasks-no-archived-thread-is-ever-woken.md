---
id: TASK-203
title: >-
  Archiving a thread deletes its scheduled tasks; no archived thread is ever
  woken
status: Done
assignee: []
created_date: '2026-12-07T10:48:42Z'
updated_date: '2026-12-07T17:39:22Z'
labels:
  - scheduled-tasks
dependencies: []
references:
  - apps/desktop/electron/scheduled-tasks/app-store-scheduled-tasks.ts
  - apps/desktop/electron/workspace/app-store-workspace.ts
  - apps/desktop/electron/orchestration/app-store-orchestration.ts
  - apps/desktop/electron/conversation/app-store-composer.ts
  - apps/desktop/electron/application/app-store.ts
  - packages/pi-sdk-driver/src/session-supervisor.ts
  - TASK-87.2
priority: high
type: bug
ordinal: 200000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the Scheduled tab filled up with 37 "Babysit PR #N" schedules, every one pointing at an archived PR Babysitter thread. Some were paused with lastError "Scheduled task target thread is missing or archived.", and 4 were still active and firing. The lead cleaned the data by hand; the code must make sure it cannot happen again.

User's words: "When something is archived, it must disappear from the Scheduled tab. No archived task can keep working, that must be a hard guarantee." Decision (asked explicitly): archiving a thread DELETES its scheduled tasks (not paused, not hidden). Unarchiving brings no schedule back.

Follows TASK-87.2, which made a user archive pause the thread's schedules (that is why paused entries piled up). Gaps found:
- User archive pauses only tasks that target the thread, not tasks whose originSessionId is the thread.
- Agent archive (archive_child_threads -> archiveIdleSession) does not touch scheduled tasks at all.
- Nothing sweeps schedules of threads archived earlier (by an older build) at startup.
- At fire time an archived target gets a failed run and a paused task with lastError instead of being removed.
- The driver brings an archived session back from the archive whenever any caller sends or queues a message to it, so a scheduled run, a child notice or an agent message that passes the app's archived check and then races an archive can wake an archived thread.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A user archive (direct or cascaded) deletes every scheduled task whose target or origin thread is archived, with no error and no run recorded
- [ ] #2 An agent archive through archive_child_threads deletes the same tasks
- [ ] #3 On app start, tasks whose target or origin thread is archived in the catalog are deleted; tasks whose thread is missing are left alone
- [ ] #4 No scheduled run is ever delivered to an archived thread; a claim or delivery that finds one deletes the task
- [ ] #5 No message from an agent, schedule or child notice can wake or unarchive an archived thread
- [ ] #6 Unarchiving a thread brings back no scheduled task
- [ ] #7 Creating a scheduled task that targets an archived thread is refused
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Picked up 2026-12-07 as OpenSpec change delete-schedules-of-archived-threads (openspec/changes/delete-schedules-of-archived-threads/).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in PR #44 (merge commit d177c021, 2026-12-07), OpenSpec change delete-schedules-of-archived-threads (archived). Archiving a thread (user, cascade or archive_child_threads) deletes the schedules that target it or that it created. A startup sweep deletes schedules of archived threads and keeps those of unknown threads. No scheduled run, agent message, queued message or non-user shell command reaches an archived thread; only the user's own composer send restores it. 18 Verified by checks in openspec/specs (thread-archive, scheduled-tasks, task-stages). Review notes are filed as TASK-207 and TASK-233.
<!-- SECTION:FINAL_SUMMARY:END -->
