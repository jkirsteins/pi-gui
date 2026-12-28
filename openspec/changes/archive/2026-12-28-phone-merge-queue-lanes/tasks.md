# Phone merge queue lanes - tasks

## 1. The task's kind in the cores

- [x] 1.1 Test first: `each_task_has_the_kind_its_chip_counts` in `crates/pi-remote-core/tests/merge_queue.rs`.
- [x] 1.2 `Entry::chip_kind` in `crates/pi-client-core/src/merge_queue.rs`; `summary` counts the chips with it.
- [x] 1.3 `MergeEntryView.kind` in `crates/pi-remote-core`, from `Entry::chip_kind`.

## 2. The section on the phone

- [x] 2.1 `MergeQueueSection.swift`: the lane header, the pause line, the card of task rows with the kind's symbol, and Leave queue in the context menu and as an accessibility action. Each lane header and each task is a list row of its own.
- [x] 2.2 `DesktopE2ETests+MergeQueue.swift`: the lane's activity is the accessibility value of the lane group.

## 3. The simulator

- [x] 3.1 The merge queue test and the glass shell test of `apps/desktop/tests/production/ios-app.spec.ts` pass.
- [x] 3.2 Screenshots of the open section in dark mode, in light mode and at a large text size, checked by eye.
