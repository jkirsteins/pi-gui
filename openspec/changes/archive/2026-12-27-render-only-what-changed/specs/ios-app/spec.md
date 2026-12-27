## ADDED Requirements

### Requirement: The shell decodes the view off the main thread and keeps the update order

`ViewPublisher` (`apps/ios/Pi/Shell/ViewPublisher.swift`) SHALL give each view a rising ticket. `publish(_:origin: .resolve)` SHALL decode off the main thread and apply on the main actor. `publish(_:origin: .send)` SHALL decode and apply on the main actor at once. A result SHALL apply only when its ticket is above the last applied one.

#### Scenario: Views decode off the main thread and a newer view always wins

- **WHEN** a test makes a `ViewPublisher<Int>` whose decode closure records whether it runs on the main thread, sleeps a random 0 to 3 ms and returns the first byte; publishes the bytes 0 to 49 with origin `.resolve`; waits until 49 is applied; then publishes 50 and 51 with origin `.resolve` and at once 52 with origin `.send`, and waits 200 ms
- **THEN** no decode with origin `.resolve` ran on the main thread, and the decode with origin `.send` did
- **AND** the applied values rise strictly, the first run ends with 49, and the last applied value is 52
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/ViewPublisherTests`

### Requirement: CoreShell publishes each render with the origin of its event

`CoreShell` SHALL publish renders after its own `send` with origin `.send` and renders after a `resolve` with origin `.resolve`, with no compare and no other decode of the view.

#### Scenario: CoreShell routes its own events and the core's answers to the right origin

- **WHEN** the check reads `apps/ios/Pi/Shell/CoreShell.swift`
- **THEN** the body of `func send` calls `handle` with `origin: .send`, and the body of `private func resolve` calls `handle` with `origin: .resolve`
- **AND** the `.render` case of `perform` calls `publisher.publish(` with the origin it was given, and nothing else
- **AND** `bincodeDeserialize` of `ViewModel` appears only in `init` and in the publisher's decode closure, and `publishView` does not appear
- **AND** the check fails on fixture copies of the file where `send` uses `.resolve`, where `resolve` uses `.send`, or where `.render` calls `publishView()`
- **Verified by:** `node --test apps/ios/scripts/core-shell-publish.test.mjs`
