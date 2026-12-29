# remote-reconnect Specification

## Purpose

TBD - created by archiving change remote-access-hardening. Update Purpose after archive.

## Requirements

### Requirement: The phone and the desktop come back after common interruptions

The phone core and the desktop bridge SHALL come back from each interruption below without pairing again. "The phone is back online" means: a handshake without a pairing secret that the desktop accepts, state online, `subscribe` for the open thread T as the first frame, a view that is not stale after the new snapshot, and no write of the credentials. "The bridge has the phone back" means: the bridge accepts the phone's new handshake and reports it connected when its `subscribe` arrives.

#### Scenario: After a desktop restart

- **WHEN** a paired core is online with a snapshot, and the relay sends `offline` presence and later `online` presence for a restarted fake desktop with the same keys and registry
- **AND** on the desktop side, a new bridge starts from the saved phones JSON that the old bridge reported last, and the paired phone reconnects
- **THEN** after `offline` the core shows desktop offline, keeps the socket open and keeps the view, stale; after `online` the core sends a handshake without a pairing secret, the state is online, the core sends `subscribe`, the new snapshot replaces the view, and the core writes nothing to storage
- **AND** the new bridge accepts the phone without a pairing secret
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core connection desktop_offline_and_back_resyncs_without_pairing && node scripts/check-cargo-test.mjs pi-remote-node bridge a_phone_pairs_and_later_reconnects_from_the_reported_registry`

#### Scenario: After Mac sleep and wake

- **WHEN** a paired core is online with thread T open, and in two runs: (a) the relay noticed the sleeping desktop and sends `offline` presence, and after the wake `online` presence; (b) the relay did not notice, and after the wake it sends only `online` presence, while the core is still online
- **AND** on the desktop side, a signed-in bridge has the phone connected, the fake clock moves on by one hour with no input, the old connection's late heartbeat timer fires, and then the bridge gets the wake input
- **THEN** in (a) the core shows desktop offline with the stale view of T after `offline`, and in (a) and (b) the phone is back online after `online`
- **AND** the late heartbeat timer makes the bridge send at most one `ping` and no close; on the wake input the bridge closes the old socket, reports the phone disconnected, opens a new connection at once with no retry timer and reports reconnecting; input on the old connection after that changes nothing; and after `ready` with `phone: true` on the new connection the bridge has the phone back
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core reconnect after_mac_sleep_and_wake_the_phone_handshakes_again && node scripts/check-cargo-test.mjs pi-remote-node bridge after_mac_sleep_and_wake_the_bridge_reconnects_at_once`

#### Scenario: After a relay redeploy

- **WHEN** a paired core, whose relay key is an App Attest key, is online with thread T open, and the relay closes its socket with code 1001; the next connection opens, the relay sends a challenge, and the shell answers the core's App Attest request with an assertion; the relay sends `offline` presence and later `online` presence
- **AND** on the desktop side, a signed-in bridge with the phone connected gets a close with code 1001, its retry timer fires, and on the new connection the relay sends `ready` with `phone: false` and then `phone-joined`
- **THEN** after the close the core's state is reconnecting with attempt 1, the view keeps T's transcript and is stale, and with jitter 0 the core connects again after 500 ms to the same URL
- **AND** on the challenge the core asks the shell for an assertion with its saved key, not for a new attestation; after `offline` it shows desktop offline; and after `online` the phone is back online
- **AND** after the close the bridge reports the phone disconnected and reconnecting and asks for one retry timer of at most 1000 ms; when it fires the bridge connects to the same URL; and after `ready` and `phone-joined` the bridge has the phone back
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core reconnect after_a_relay_redeploy_the_phone_reconnects_and_asserts && node scripts/check-cargo-test.mjs pi-remote-node bridge after_a_relay_redeploy_the_bridge_reconnects`

#### Scenario: After a network switch

- **WHEN** a paired core is online with thread T open, with jitter 0, and in two runs: (a) the shell reports the socket closed with code 1006 and then a network change, before the retry timer fires; (b) the socket goes silent with no close report, and the shell reports a network change
- **AND** on the desktop side, a signed-in bridge with the phone connected gets no input at all on its connection for three heartbeat ticks
- **THEN** in (a) the core connects again at once on the network change, the old retry timer starts nothing when it fires, and after the new socket opens and the relay sends `online` presence the phone is back online
- **AND** in (b) the core sends one `ping` on the network change; 2000 ms later, with no frame, it closes the socket and connects again at once; and after the new socket opens and the relay sends `online` presence the phone is back online
- **AND** on the third silent tick the bridge closes the socket, reports the phone disconnected and asks for one retry timer of at most 1000 ms; when it fires the bridge connects again; and after `ready` with `phone: true` the bridge has the phone back
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core reconnect after_a_network_switch_the_phone_reconnects && node scripts/check-cargo-test.mjs pi-remote-node bridge after_a_network_switch_the_bridge_drops_the_silent_socket_and_reconnects`

#### Scenario: After a long time in the background

- **WHEN** a paired core is online with thread T open, with jitter 0, and the app is suspended for one hour: the fake clock moves on by one hour while no timer fires and no event arrives, and on resume every overdue timer fires at once; and in two runs: (a) on resume the shell reports the socket closed with code 4408 and then foreground; (b) the shell reports foreground, and the socket stays silent after the resume
- **AND** on the desktop side, while the phone is away the relay sends the bridge `phone-left`, and when the phone comes back `phone-joined`
- **THEN** during the suspension the core requests no new socket
- **AND** in (a) the core connects again at once on the foreground report, and after the new socket opens and the relay sends `online` presence the phone is back online
- **AND** in (b) within 2000 ms of fake time after the foreground report the core closes the silent socket and connects again at once; and after the new socket opens and the relay sends `online` presence the phone is back online
- **AND** after `phone-left` the bridge reports the phone disconnected and sends nothing for main's next message, and after `phone-joined` the phone's new handshake is accepted and the bridge reports the phone connected when its first frame decrypts
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core reconnect after_a_long_time_in_the_background_the_phone_reconnects && node scripts/check-cargo-test.mjs pi-remote-node bridge a_replayed_handshake_does_not_count_as_a_connected_phone`
