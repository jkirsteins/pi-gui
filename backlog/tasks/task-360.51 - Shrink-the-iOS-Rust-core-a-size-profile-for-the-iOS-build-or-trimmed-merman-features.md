---
id: TASK-360.51
title: >-
  Shrink the iOS Rust core: a size profile for the iOS build, or trimmed merman
  features
status: To Do
assignee: []
created_date: '2026-12-23T10:09:02Z'
labels:
  - ios
  - rust
  - size
dependencies: []
parent_task_id: TASK-360
priority: low
type: chore
ordinal: 608000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-360.33 added merman, a Rust Mermaid renderer, to the phone's Rust core. The stripped iOS core library grew from 3.3 MB to 24.5 MB, about +9 MB of download after compression. TASK-360.14 (App Store release) chose on 2026-12-23 to ship without size tuning: the app is far below every App Store limit (the cellular limit is 200 MB), and tuning would save only about 2 MB of download.

Options measured in TASK-360.33:
- **A Cargo profile for the iOS core only**, with LTO and size optimisation for dependencies: about +17 MB instead of +21 MB (+7 MB compressed). The iOS core and the desktop's Rust addon share one release profile today, so the profile must apply to the iOS build only, to keep desktop builds fast. Xcode Cloud iOS builds get slower by a few minutes.
- **Trimming merman's features or diagram types:** the biggest saving, but some diagrams stop rendering on the phone.

Not part of the running epic workflow.

Related tasks: TASK-360.33, TASK-360.14, TASK-442.2
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The iOS core library is smaller than 24.5 MB stripped, measured and recorded before and after
- [ ] #2 Desktop release builds of the Rust addon are not slower
- [ ] #3 Every Mermaid diagram type the phone renders today still renders, unless the user agrees to drop one
<!-- AC:END -->
