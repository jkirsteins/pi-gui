## ADDED Requirements

### Requirement: The FFI object frees the socket stream of a closed connection

The FFI object SHALL hold the stream of socket events of a connection only while the connection is open. It SHALL drop the stream when the shell resolves it with `Closed`, and when the core asks the shell to close that connection. A later output for a dropped stream SHALL return an empty list and SHALL NOT change the core. The core's connect command SHALL end once its stream is dropped.

#### Scenario: Many reconnects leave only the live connection's stream

- **WHEN** a test loads stored credentials through the FFI object and then, 100 times, resolves the current connect request with `Closed { code: 1006 }` and sends the network-changed event
- **THEN** right after each `Closed` the FFI object holds no socket stream
- **AND** each network-changed event returns a new connect request
- **AND** after the last one the FFI object holds exactly one socket stream, the one of the newest connection
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core ffi reconnects_hold_only_the_live_socket_stream`

#### Scenario: A connection the core closes itself frees its stream

- **WHEN** a test loads stored credentials through the FFI object, resolves the connect request with `Opened`, and resolves each heartbeat timer request until the core asks the shell to close the connection
- **THEN** the FFI object holds no socket stream
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core ffi a_core_closed_connection_holds_no_socket_stream`

#### Scenario: A late event for a closed connection is ignored

- **WHEN** a test resolves a connect request with `Closed { code: 1006 }`, sends the network-changed event, and then resolves the old connect request again with `Opened` and with `Closed { code: 4447 }`, the code that ends the pairing
- **THEN** each late resolve returns an empty list
- **AND** the view bytes are the same as before the late resolves
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core ffi a_late_event_for_a_closed_connection_is_ignored`

#### Scenario: The connect command ends once its stream is dropped

- **WHEN** a test runs the app's update with the start event and then with the loaded stored credentials, takes the connect request from the returned command, and resolves it with `Closed { code: 1006 }`
- **THEN** the command is not done while the test still holds the request
- **AND** the command is done after the test drops the request
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core connection the_connect_command_ends_when_its_stream_is_dropped`
