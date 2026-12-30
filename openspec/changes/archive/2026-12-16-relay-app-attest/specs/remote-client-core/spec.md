## ADDED Requirements

### Requirement: The core proves the phone to the relay with App Attest

On a relay `challenge`, the core SHALL have the shell attest a new key while its pairing has no accepted key, and assert with that key after, over the SHA-256 of `pi-relay-phone-v1\n<room id>\n<phone id>\n<nonce>`, and send the result before any binary frame. It SHALL save the accepted key with its credentials. Without App Attest it SHALL send the development proof. Close codes 4445 to 4447 SHALL end like a refused handshake.

#### Scenario: Pairing attests a new key, and later connections assert with it

- **WHEN** the user scans a pairing code for room `room-1` whose secret is 16 bytes of value 5, the socket opens, and the fake relay sends a challenge whose nonce is 43 `C` characters
- **THEN** the core requests `Attest` with the client data hash `33f2f757a70e3f6ecc474fa352f353caa76a44b7ca80881489822c240660a314` and sends no frame
- **WHEN** the shell answers `Attested` with key K and attestation bytes X
- **THEN** the core sends the text `{"type":"attest","key":"<base64url of K>","attestation":"<base64url of X>"}` and no binary frame
- **WHEN** the relay sends `online` presence and the fake desktop accepts the pairing
- **THEN** the state is online, and the saved credentials hold K
- **WHEN** the core starts again from those credentials, connects, and gets a challenge
- **THEN** it requests `Assert` with key K and the hash of the new client data, and when the shell answers `Asserted` with bytes Y it sends `{"type":"assert","key":"<base64url of K>","assertion":"<base64url of Y>"}`
- **WHEN** in another run a relay sends `online` presence with no challenge
- **THEN** the core requests no App Attest effect and starts the Noise handshake
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core pairing pairing_attests_a_new_key_and_later_connections_assert`

#### Scenario: Without App Attest the core sends the development proof

- **WHEN** the user scans a pairing code, the relay sends a challenge, and the shell answers `Attest` with `Unsupported`
- **THEN** the core sends `{"type":"attest","key":"<phone id>","dev":true}`
- **WHEN** the relay sends `online` presence, the pairing completes, and the core starts again from the saved credentials and gets a challenge
- **THEN** it sends `{"type":"assert","key":"<phone id>","dev":true}` and requests no App Attest effect
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core pairing without_app_attest_the_core_sends_the_development_proof`

#### Scenario: Relay refusals of the phone end the pairing, and other proof errors retry

- **WHEN** in separate runs: (a) a paired core's socket is closed with 4447; (b) a pairing core's socket is closed with 4446; (c) a pairing core's socket is closed with 4445; (d) a paired core's socket is closed with 4443; (e) a pairing core's attestation is refused with 4442; (f) the shell answers `Attest` with `Failed`
- **THEN** (a) the state is revoked and the stored credentials are deleted; (b) and (c) the state is unpaired with the pairing error "refused" and nothing is saved; and in (a), (b) and (c) the core requests no retry timer and no new socket, even after a foreground report and 10 minutes of fake time
- **AND** (d) the state is reconnecting, the core waits with backoff, and the next connection requests `Assert` again; (e) the state is reconnecting, and after the backoff the next connection requests `Attest` again; (f) the core closes the socket, the state is reconnecting, and it retries with backoff
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core connection relay_refusals_end_the_pairing_and_proof_errors_retry`
