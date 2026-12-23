## MODIFIED Requirements

### Requirement: Peers agree on a protocol version in the handshake

The phone SHALL send its version range in the first handshake message, and both sessions SHALL use the highest version both support. When the ranges do not overlap, both sides SHALL get an incompatible-version result naming both ranges, no session SHALL open, and no pairing secret SHALL be used up. The crate SHALL support versions 1 to 3. A peer SHALL send image messages only on version 2 or higher, and upload messages or attachment ids only on version 3 or higher.

#### Scenario: Overlapping ranges agree on the highest common version

- **WHEN** a phone supporting versions 1 to 3 connects to a desktop supporting versions 2 to 4
- **AND** separately, a phone and a desktop that both use the crate's own supported range connect
- **AND** separately, a phone with the crate's own range connects to a desktop supporting versions 1 to 2
- **THEN** both sessions of the first pair report version 3
- **AND** the crate's own supported range is 1 to 3, and both sessions of the second pair report version 3
- **AND** both sessions of the third pair report version 2
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol versions overlapping_ranges_agree_on_the_highest_common_version`

#### Scenario: Disjoint ranges give an incompatible-version result naming both ranges

- **WHEN** a phone supporting versions 1 to 1 presents a valid pairing secret to a desktop supporting versions 2 to 3
- **THEN** the desktop's result is incompatible-version with its own range 2 to 3 and the phone's range 1 to 1, and the phone's result is incompatible-version with its own range 1 to 1 and the desktop's range 2 to 3
- **AND** no session opens, and the pairing secret can still be used afterwards
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol versions disjoint_ranges_give_incompatible_version_naming_both_ranges`

## ADDED Requirements

### Requirement: Upload messages carry an attachment from the phone to the desktop in chunks that fit one frame

The envelope SHALL have `upload_start`, `upload_chunk`, `upload_ack` and `upload_result`, and `send`, `steer` and `queue` SHALL have an optional `attachments` list of upload ids, left out when empty. The largest `upload_chunk` SHALL encrypt into one frame. A `send` without attachments SHALL keep its version 2 JSON.

#### Scenario: Upload messages have the documented JSON and the largest chunk fits one frame

- **WHEN** the test serializes and parses back each upload message, a `send` with the attachments "c1-0" and "c1-1", and a `send` with no attachments
- **THEN** each one equals its JSON string in design.md, decision 2, and parses back to the same value
- **AND** the `send` with no attachments is `{"type":"command","content":{"id":"c1","thread":"t","action":{"type":"send","content":{"text":"hi"}}}}`
- **WHEN** an open session encrypts an `upload_chunk` with 48000 bytes of data, an upload id of 64 characters and the offset 26214400
- **THEN** it gets one frame of at most 65535 bytes, and the peer decrypts it to the same message
- **AND** the crate's `UPLOADS_SINCE_VERSION` is 3, `MAX_UPLOAD_BYTES` is 26214400, `UPLOAD_CHUNK_BYTES` is 48000 and `UPLOAD_ACK_EVERY` is 8
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol uploads upload_messages_have_the_documented_json_and_the_largest_chunk_fits_one_frame`
