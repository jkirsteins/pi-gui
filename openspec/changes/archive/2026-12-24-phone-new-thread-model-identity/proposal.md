## Why

On the iOS phone app, the New thread sheet builds its model menu with `ForEach(newThread.models, id: \.model)`. When two providers offer a model with the same ID, the rows get the same identity. SwiftUI then shows one row twice and drops the other. So the second provider's model cannot be picked from the New thread sheet.

## What Changes

- The New thread model menu gives each entry its own row identity. Every (provider, model) entry shows once, and picking a row starts the thread with that row's provider and model.
- The demo New thread options add a third model: provider `anthropic`, model `claude-sonnet-5-5`, label "Anthropic: Claude Sonnet 5.5". It has the same model ID as the demo's `claude-bridge` Sonnet.
- A new iOS UI test covers the same-ID case.

Not changing: the Default row, the thinking picker, the thread composer's model picker (PR #228), and the remote protocol.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ios-app`: the New thread model menu shows every (provider, model) entry once, and the demo offers two models with the same ID under different providers.

## Impact

- `apps/ios/Pi/Views/NewThreadSheet.swift` (`pickers`).
- `crates/pi-remote-core/src/demo.rs` (`new_thread_options`).
- `apps/ios/PiUITests/DemoTests+NewThread.swift` (new test).
