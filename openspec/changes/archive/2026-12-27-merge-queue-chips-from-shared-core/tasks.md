## 1. Cores

- [x] 1.1 Failing tests: the shared summary carries its chips in the fixed order with no zero count; the wasm view carries them and the text of an empty row; the phone row carries them
- [x] 1.2 `Summary.chips` and `Summary::plain_text` in `pi_client_core::merge_queue`; the four counts are removed
- [x] 1.3 `MergeQueueRowView.chips` in the phone core, in place of the four counts
- [x] 1.4 The wasm view's summary has `chips` and `emptyText`

## 2. Shells

- [x] 2.1 The app draws `chips` as they come; a kind maps to its symbol and color
- [x] 2.2 The desktop row draws the chips with a lookup table from kind to icon, and the core's text when there is none
- [x] 2.3 The desktop toggle's accessible name is "Merge queue, <summary text>"
- [x] 2.4 The Electron test reads the accessible name and the chips

## 3. Checks

- [x] 3.1 `node scripts/build-client-core.mjs`, `cargo test -p pi-remote-core -p pi-client-core`, `pnpm check:rust`
- [x] 3.2 `core/merge-queue.spec.ts` and `core/render-scope.spec.ts`
- [x] 3.3 `node apps/ios/scripts/ios.mjs lint`, and the merge queue and glass shell production tests
- [x] 3.4 `pnpm check`, the lifecycle plugin tests and the OpenSpec validation
