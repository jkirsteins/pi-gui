## Context

The New thread sheet (`apps/ios/Pi/Views/NewThreadSheet.swift`, `pickers`) lists `newThread.models` with `ForEach(newThread.models, id: \.model)`. Two entries with the same model ID from two providers get the same SwiftUI identity. The core already handles the pick correctly: `Event::PickNewThreadModel` stores `(provider, model)`, and `picked_model` in `crates/pi-remote-core/src/app.rs` matches on both. So the defect is only the Swift row identity.

PR #228 (change `phone-thread-model-and-header-taps`, still open against `jk`) fixed the same defect in `ComposerBar.swift` with `ForEach(Array(models.enumerated()), id: \.offset)`. It also added `anthropic` / `claude-sonnet-5-5` ("Anthropic: Claude Sonnet 5.5") to the demo thread options only (`thread_models()`).

## Goals / Non-Goals

Goals:
- Every New thread model entry shows once and picks its own provider.
- The demo New thread options cover the same-ID case, so a UI test can prove it.

Non-Goals:
- The thread composer's model picker (PR #228).
- Protocol or core changes.
- The Default row and the thinking picker.

## Decisions

### 1. Row identity is the list position

Use `ForEach(Array(newThread.models.enumerated()), id: \.offset) { _, entry in ... }`. This is the same shape as PR #228's composer fix. The list is rebuilt from the core's view on each change, so position is a stable enough identity for a menu. A composite key such as `provider + ":" + model` would also work, but it adds a second pattern to the codebase for the same problem.

### 2. Demo New thread options reuse PR #228's third model

Add `ModelChoice { provider: "anthropic", model: "claude-sonnet-5-5", label: "Anthropic: Claude Sonnet 5.5" }` as the third entry of `new_thread_options` in `crates/pi-remote-core/src/demo.rs`. The default model stays `claude-bridge` / `claude-opus-5-5`. This is exactly the model PR #228 adds to `thread_models()`, so both demo lists offer the same models.

### 3. Avoiding conflicts with PR #228

PR #228 rewrites `new_thread_options` to use `models: Self::demo_models()` and adds `thread_models()` = `demo_models()` plus the Anthropic entry.

- If PR #228 is merged into `jk` before build starts, merge `jk` in first. Then change only the line `models: Self::demo_models(),` in `new_thread_options` to `models: Self::thread_models(),`. Do not add a new helper.
- If PR #228 is not merged, add the Anthropic entry inline as the third item of the `models: vec![...]` in `new_thread_options`. Touch no other lines of `demo.rs`. When `jk` later brings in PR #228, the conflict is in that one block. Resolve it to `models: Self::thread_models(),`.
- The UI test goes in a new function in `DemoTests+NewThread.swift`. PR #228 does not touch that file.

### 4. The test

New test `testNewThreadModelsWithTheSameIdFromTwoProviders` in `apps/ios/PiUITests/DemoTests+NewThread.swift`. It opens the New thread sheet in demo mode and picks "pi-gui". It opens `new-thread-model` and checks that "Anthropic: Claude Sonnet 5.5" exists and that there is exactly one button "Claude Sonnet 5.5" and one "Anthropic: Claude Sonnet 5.5". It picks "Claude Sonnet 5.5" and checks the picker label. It reopens the menu, picks "Anthropic: Claude Sonnet 5.5", checks the picker label, types "Use anthropic", taps Send, and checks that `composer-model` reads "anthropic:claude-sonnet-5-5". The existing `testNewThreadAttachmentsModelAndThinking` stays as it is and still covers the `claude-bridge` Sonnet pick end to end.

## Spikes

Run in a throwaway worktree at `/tmp/spike-ntm` (detached at this branch's HEAD), removed afterwards.

1. Added only the Anthropic demo entry and the new test, with the current `ForEach(..., id: \.model)`. Ran `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testNewThreadModelsWithTheSameIdFromTwoProviders`. Result: exit 1. The test failed at `anthropic.waitForExistence`: the menu had no "Anthropic: Claude Sonnet 5.5" row. This confirms the bug and that the test catches it. (The first run took about 20 minutes because it built the Rust core from cold.)
2. Changed the `ForEach` to `Array(newThread.models.enumerated()), id: \.offset`. Ran the new test: exit 0, about 2 minutes. Ran `testNewThreadAttachmentsModelAndThinking`: exit 0. So the third demo model does not break the existing test.
3. Searched the Rust tests for assertions on the demo New thread model list: none (`crates/pi-remote-core/tests/demo.rs` does not check models; `tests/new_thread.rs` uses its own fixtures). No Rust test needs a change.

## Risks / Trade-offs

- [Row identity by position] -> If the list changed while the menu was open, rows could animate oddly. The menu closes on pick, and the same pattern is already accepted in PR #228.
- [Merge conflict with PR #228 in `demo.rs`] -> Decision 3 limits it to one block with a known resolution.

## Review bar

The scenario checks prove, on the iOS simulator with the demo host: the New thread model menu shows each same-ID entry exactly once with its own label, picking each entry updates the picker label to that entry, and a thread started with the Anthropic entry carries `anthropic:claude-sonnet-5-5`. The existing test still proves the `claude-bridge` Sonnet pick reaches the new thread.

They leave out: a real desktop host (only the demo host is used), menu visuals and animation, and the iPad layout. These are accepted risks.
