# Tasks

## 1. The program

- [ ] 1.1 Write `crates/pi-remote-node/examples/fake_desktop.rs` as design Decisions 1 to 3 say. No new dependency. A connection that closes early must not print a panic.

## 2. The test command

- [ ] 2.1 `ios.mjs test` builds and starts the program as Decisions 3 and 4 say, and passes the pairing. The run fails when the program ends early.
- [ ] 2.2 Write `apps/ios/scripts/fake-desktop.test.mjs` with the two checks of the spec. Add it to `test:guards` in `package.json`, with the life check skipped where `/usr/bin/lockf` is missing. Check that CI's guard job has Cargo; if not, skip the dependency part there with a message.
- [ ] 2.3 See the life check fail when the program ignores the end of stdin, and undo it.

## 3. The UI tests

- [ ] 3.1 Move the "forget the pairing" teardown of `launchUnreachable` into a shared helper in `Support.swift` (Decision 5).
- [ ] 3.2 Write `apps/ios/PiUITests/FakeDesktopTests.swift` with the three tests of the spec.
- [ ] 3.3 See each test fail, and undo it: a wrong subtitle in `ThreadScreen.swift`; `.inline` in place of `.large` in `RootView.swift`; the program does not add the sent message.

## 4. Finish

- [ ] 4.1 Update the `test` row and the debug switches part of `apps/ios/README.md`.
- [ ] 4.2 Run every `Verified by` command, a full `ios.mjs test`, `pnpm check`, `pnpm check:ios` and `pnpm check:rust`.
