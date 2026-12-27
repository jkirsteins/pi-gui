## 1. Cores

- [x] 1.1 Failing tests: the shared summary carries the four counts; the phone row carries them for no lane, for the mixed lanes, for a calm lane and for two paused lanes
- [x] 1.2 `Summary` in `pi_client_core::merge_queue` has `paused`, `merging`, `waiting` and `fixing`
- [x] 1.3 `MergeQueueRowView` has the same four counts

## 2. App

- [x] 2.1 The row shows one chip per count that is not zero, and the core's text when every count is zero
- [x] 2.2 The chips go under the title when both do not fit one line
- [x] 2.3 `testShowsMergeQueueLeavesAndResumes` checks the chips of each queue state; `testGlassShell` checks "Empty" and no chip

## 3. Checks

- [x] 3.1 `cargo test -p pi-remote-core -p pi-client-core`, `pnpm check:rust`, `node apps/ios/scripts/ios.mjs lint`
- [x] 3.2 The merge queue and the glass shell end-to-end tests
- [x] 3.3 `pnpm check` and the OpenSpec validation
