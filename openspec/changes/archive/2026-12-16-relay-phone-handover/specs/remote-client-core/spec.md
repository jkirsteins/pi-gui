## MODIFIED Requirements

### Requirement: The core pairs from a scanned code and reconnects with stored credentials

The `pi-remote-core` crate SHALL pair from a scanned code, save the credentials, and reconnect with them and no secret. Its relay phone id SHALL come from the secret through `PairingSecret::phone_id`. Its state SHALL be one of starting, unpaired, connecting, online, desktop offline, reconnecting, in use elsewhere, incompatible, revoked and demo. A relay close because this phone connected again SHALL stop retrying until a foreground report.

#### Scenario: A scanned code pairs, and a relaunch reconnects from stored credentials

- **WHEN** a core starts with empty storage, and the user scans, with no device name, the pairing code of a fake desktop with relay URL `wss://relay.test/`, room id `room-1` and a secret of 16 bytes of value 5, and the socket opens and the relay reports the desktop online
- **THEN** the core connects to `wss://relay.test/v1/rooms/room-1/phone/WH2zbxNIaypRgFiPHCdroA`, asks the shell for no 16-byte random value, and sends one handshake message that carries the secret, and the fake desktop's `respond` reports a newly paired device
- **AND** the state is starting before the start event, and then goes unpaired, connecting, online; the core saves credentials once; its first frame after the handshake is `subscribe` with no thread; and after the desktop's snapshot the view is not stale
- **AND** a new core that starts with those saved credentials connects to the same URL with the same phone id, the desktop accepts it as a known device without a secret, and its state goes starting (before the start event), connecting, online
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core pairing pairs_from_a_scanned_code_and_reconnects_from_stored_credentials`

#### Scenario: A bad code, a refused pairing, an incompatible desktop, a revoked phone and a replaced socket stop retrying

- **WHEN** in five runs: (a) the user scans text that is not a pairing code; (b) a first pairing is refused because the secret expired; (c) the desktop supports only protocol version 2; (d) a phone with stored credentials is refused because the desktop revoked its key; (e) a paired core is online with a snapshot and thread T open, and the relay closes its socket with code 4409
- **THEN** (a) the state stays unpaired with the pairing error "invalid code", and the core requests no socket; (b) the state is unpaired with the pairing error "refused" and nothing is saved; (c) the state is incompatible and names the phone range 1 to 1 and the desktop range 2 to 2, and nothing is saved; (d) the state is revoked and the stored credentials are deleted, and when the user then scans a new pairing code whose secret is 16 bytes of value 6, the scan makes the core ask the shell for one 32-byte random value and no other random value, and the core connects with the phone id `Jf3CPoTYBrOgApw5lrXhXQ`, which differs from the revoked pairing's id; in (b), (c) and (d) the core requests a socket close for that connection right after the desktop's reply; (e) the state is in use elsewhere, the view keeps the thread list and T's transcript, is stale, and every composer action is disabled
- **AND** in (b), (c) and (d) the core requests no retry timer and no new socket, even after the shell reports foreground and 10 minutes of fake time pass
- **AND** in (e) the core requests no retry timer and no new socket in 10 minutes of fake time or after a network change; a foreground report then connects once to the same URL; when that socket is also closed with 4409 the state is in use elsewhere again and 10 more minutes start nothing; after the next foreground report the desktop accepts the phone as a known device without a secret, the state is online, and storage is not written
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core pairing ending_answers_stop_retrying`

## ADDED Requirements

### Requirement: The core sends the device name when it pairs

The shell SHALL give the device name, or none, with the scanned code, and the core SHALL send it in `Hello` when it pairs. Why: during a handover, the desktop's "Allow this phone?" dialog shows this name (TASK-360.6, from `Hello.name`) and says which paired phone it replaces. The user needs it to tell the new phone from the old one before allowing it. A reconnect with stored credentials SHALL send no name.

#### Scenario: The device name reaches the desktop at pairing

- **WHEN** a core with empty storage scans a fake desktop's pairing code with the device name "Ana's iPhone", and pairs and goes online
- **AND** a second core with empty storage scans another pairing code with no device name, and pairs
- **AND** a third core starts from the first core's saved credentials and goes online
- **THEN** the fake desktop's `respond` reports the name "Ana's iPhone" for the first pairing, no name for the second, and no name for the third core's handshake
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core pairing the_device_name_reaches_the_desktop_at_pairing`
