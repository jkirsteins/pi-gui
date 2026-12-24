## 1. Same-ID models in the New thread menu

- [x] 1.1 If PR #228 is merged into `jk`, merge `jk` into this branch first (no rebase). See design.md, decision 3.
- [x] 1.2 Write `testNewThreadModelsWithTheSameIdFromTwoProviders` in `apps/ios/PiUITests/DemoTests+NewThread.swift` as described in design.md, decision 4.
- [x] 1.3 Add the demo model `anthropic` / `claude-sonnet-5-5` / "Anthropic: Claude Sonnet 5.5" as the third entry of `new_thread_options` in `crates/pi-remote-core/src/demo.rs` (design.md, decisions 2 and 3). Keep the default model as it is.
- [x] 1.4 Run the new test and confirm it fails on the current `ForEach` (no Anthropic row).
- [x] 1.5 In `apps/ios/Pi/Views/NewThreadSheet.swift` `pickers`, change `ForEach(newThread.models, id: \.model) { entry in` to `ForEach(Array(newThread.models.enumerated()), id: \.offset) { _, entry in`.
- [x] 1.6 Run `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testNewThreadModelsWithTheSameIdFromTwoProviders` and `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testNewThreadAttachmentsModelAndThinking`. Both pass.
- [x] 1.7 Commit with this OpenSpec change and push.
