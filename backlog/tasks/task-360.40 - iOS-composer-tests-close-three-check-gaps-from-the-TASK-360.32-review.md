---
id: TASK-360.40
title: 'iOS composer tests: close three check gaps from the TASK-360.32 review'
status: To Do
assignee: []
created_date: '2026-12-17T17:22:09Z'
labels:
  - ios
  - tests
dependencies: []
parent_task_id: TASK-360
priority: low
type: chore
ordinal: 579000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review notes on PR #189 (TASK-360.32, iOS composer like desktop). These are check gaps only, not defects:
1. `apps/ios/scripts/ios.test.mjs`: the simulator-reuse test counts uninstalls but does not assert that each uninstall comes before its xcodebuild run.
2. `apps/ios/PiUITests/DemoTests+Composer.swift`: the field-height check proves the field stops growing, not that the cap is at six lines.
3. `apps/ios/PiUITests/LayoutTests.swift`: the 44-point layout walk never types on a running thread, so it never measures Queue or Steer.

Related tasks: TASK-360.32
<!-- SECTION:DESCRIPTION:END -->
