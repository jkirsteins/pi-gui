---
id: TASK-360.53
title: >-
  iOS composer: Queue button while editing a queued message is enabled by an
  unrelated attachment with blank text
status: To Do
assignee: []
created_date: '2026-12-25T04:21:17Z'
labels:
  - ios
  - remote
dependencies: []
parent_task_id: TASK-360
priority: low
ordinal: 658000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #249 (phone queued messages, OpenSpec change phone-queued-messages). In apps/ios/Pi/Views/ComposerBar.swift:12, edit mode's Queue button uses the normal composer input predicate (text or attachments). So a draft attachment unrelated to the edit enables Queue while the edit field is empty. The Rust core ignores blank edit text, so the enabled button does nothing. Fix: while editing a queued message, enable Queue only for non-blank text.

Related tasks: TASK-360.32
<!-- SECTION:DESCRIPTION:END -->
