## 1. Tests first

- [x] 1.1 In `crates/pi-remote-core/tests/ffi.rs`, add `mod common;` and a helper that starts a `CoreFfi`, sends `Event::Start`, resolves the store load with the stored credentials of `paired_online(&mut FakeDesktop::new()).store`, and returns the connect request id.
- [x] 1.2 Add `reconnects_hold_only_the_live_socket_stream`: 100 times resolve the current connect id with `Closed { code: 1006 }`, send `Event::NetworkChanged` and take the new connect id. Assert each cycle gives a connect request and `socket_streams() == 1` at the end.
- [x] 1.3 Add `a_core_closed_connection_holds_no_socket_stream`: resolve the connect id with `Opened`, then resolve each returned timer request with `()` until a `SocketOperation::Close` request comes back (at most 10 rounds). Assert the close came and `socket_streams() == 0`.
- [x] 1.4 Add `a_late_event_for_a_closed_connection_is_ignored`: close the first connection with `Closed { code: 1006 }`, send `Event::NetworkChanged`, save `core.view()`, then resolve the old connect id with `Opened` and with `Closed { code: 4447 }`. Assert both return an empty list and `core.view()` equals the saved bytes.
- [x] 1.5 In `crates/pi-remote-core/tests/connection.rs`, add `the_connect_command_ends_when_its_stream_is_dropped` as in design.md finding 7: update with `Event::Start`, then `Event::Loaded(Some(creds))` with the stored credentials of `paired_online`. Take the `Effect::Socket` connect request from `cmd.effects()`, resolve it with `Closed { code: 1006 }`, drain `cmd.events()`, then assert `!cmd.is_done()`. Drop the request and assert `cmd.is_done()`.
- [x] 1.6 Run the four tests. The three FFI tests fail (the count method does not exist yet). The command test passes already, because it pins the behaviour the FFI fix relies on.

## 2. Own request table in `CoreFfi`

- [x] 2.1 Rewrite `crates/pi-remote-core/src/ffi.rs` as in design.md decision 1: `Core<RemoteCore>` plus a `Mutex<Requests>` table, the `Output` wrapper that implements `Resolvable<&[u8]>`, and `update`, `resolve`, `view` and `register`. Keep the exported methods and their signatures.
- [x] 2.2 Add the Rust-only `socket_streams()` in a plain `impl CoreFfi` block (design.md decision 2).
- [x] 2.3 Run `node scripts/check-cargo-test.mjs pi-remote-core ffi <name>` for the three new FFI tests, `node scripts/check-cargo-test.mjs pi-remote-core connection the_connect_command_ends_when_its_stream_is_dropped`, and `a_shell_drives_the_core_through_the_ffi_bridge`, then `cargo test -p pi-remote-core --test connection --test reconnect`, and `cargo clippy -p pi-remote-core --all-targets`.
- [x] 2.4 Commit the change folder with the tests and the code, and push.
