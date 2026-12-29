# remote-protocol Specification

## Purpose

TBD - created by archiving change remote-protocol-channel. Update Purpose after archive.

## Requirements

### Requirement: A phone pairs once with a one-time secret and then reconnects with its stored keys

The `pi-remote-protocol` crate SHALL let a phone open an encrypted session with the desktop using the desktop's public key from a pairing payload. The first connection SHALL carry the one-time pairing secret, and the desktop SHALL then add the phone's key to its device registry and report the new device with its key. Later connections SHALL use the stored keys and no secret. All randomness and time SHALL come from the caller, so the same inputs give byte-identical frames.

#### Scenario: First pairing with the secret opens a session and reports the new device

- **WHEN** the desktop creates a pairing secret in a fresh registry, and the phone starts a handshake with the desktop's public key and that secret, and the desktop answers it
- **THEN** both sides get an open session, and the desktop's result says this handshake paired a device and names the phone's public key
- **AND** the registry now knows the phone's key, and a message encrypted by either side is decrypted unchanged by the other
- **AND** running the same pairing again with the same seeds, keys and time gives byte-identical handshake frames
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol pairing first_pairing_opens_a_session_and_reports_the_new_device`

#### Scenario: A paired phone reconnects without the secret

- **WHEN** a phone that paired earlier starts a new handshake with its stored key pair and no pairing secret
- **THEN** both sides get an open session, and the desktop's result says this was a known device, not a new pairing, and names the phone's key
- **AND** messages pass both ways in the new session
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol pairing paired_phone_reconnects_without_the_secret`

### Requirement: The desktop refuses used or expired secrets and unknown or revoked devices

The desktop SHALL refuse a pairing secret that is unknown, used or expired, a device key it does not know when no secret is given, and a revoked device key even with a valid secret. A refused handshake SHALL open no session. The desktop SHALL get the reason, and the phone SHALL get a refused result. The registry SHALL keep its state through a round trip of its JSON form.

#### Scenario: A pairing secret is refused after one use or after it expires

- **WHEN** a secret has paired one phone, the registry is saved to JSON and loaded again, and a second phone presents the same secret
- **AND** separately, a phone presents a different secret at or after that secret's expiry time
- **THEN** the desktop refuses both handshakes with an invalid-pairing-secret result, the phone gets a refused result each time, and no session opens
- **AND** neither phone's key is added to the registry
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol pairing pairing_secret_is_refused_after_one_use_or_expiry`

#### Scenario: An unknown or revoked device key is refused

- **WHEN** a phone whose key the registry does not know connects without a secret
- **AND** a paired phone whose key the desktop has revoked connects, once without a secret and once with a new valid secret
- **THEN** the desktop refuses the first with an unknown-device result and both others with a revoked-device result, the phone gets a refused result each time, and no session opens
- **AND** the valid secret presented by the revoked phone is not used up
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol pairing unknown_or_revoked_device_is_refused`

### Requirement: Frames that are tampered, replayed, reordered or wrongly keyed are refused

A session SHALL refuse every frame that fails Noise authentication: a changed byte, a repeated frame, an out-of-order frame or a frame made with other keys. A refused frame SHALL never be returned as a message, and it SHALL close the session. Each side SHALL refuse a handshake message that was not made for or by the key it expects.

#### Scenario: A tampered frame is refused and closes the session

- **WHEN** one byte of a valid frame is changed before the receiving session decrypts it
- **THEN** decrypting returns a refused-frame error and no message
- **AND** the original, unchanged frame is then refused too, because the session is closed
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol frames tampered_frame_is_refused_and_closes_the_session`

#### Scenario: Replayed and reordered frames are refused

- **WHEN** a receiving session decrypts frame 1 and then gets frame 1 again
- **AND** in a second session the receiver gets frame 2 before frame 1
- **THEN** the repeated frame 1 and the early frame 2 are refused and no message is returned for them
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol frames replayed_and_reordered_frames_are_refused`

#### Scenario: Frames and replies made with the wrong keys are refused

- **WHEN** a session gets a valid frame from a different session between the same two devices
- **AND** a phone that expects one desktop key gets a handshake reply from a responder with another key
- **AND** a desktop gets a first handshake message that a phone made for another desktop key
- **THEN** the frame is refused with no message, the phone's handshake fails with no session, and the desktop's result is a handshake failure with no reply and no change to its registry
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol frames wrongly_keyed_frames_and_replies_are_refused`

### Requirement: Peers agree on a protocol version in the handshake

Both sessions SHALL use the highest version in both peers' ranges. Ranges that do not overlap SHALL give both sides an incompatible-version result naming both ranges, open no session and use up no secret. The crate SHALL support versions 1 to 13. Each feature's first version is a `*_SINCE_VERSION` constant of the crate; the `archive` thread action needs version 9, the backlog messages need version 10, the New project messages need version 11, the queue actions need version 12 and the decision messages need version 13.

#### Scenario: Overlapping ranges agree on the highest common version

- **WHEN** a phone supporting versions 1 to 3 connects to a desktop supporting versions 2 to 4
- **AND** separately, a phone and a desktop that both use the crate's own supported range connect
- **AND** separately, a phone with the crate's own range connects to a desktop supporting versions 1 to 6, and another to a desktop supporting versions 1 to 5
- **THEN** both sessions of the first pair report version 3
- **AND** the crate's own supported range is 1 to 13, and both sessions of the second pair report version 13
- **AND** both sessions with the desktop supporting 1 to 6 report version 6, and both with the desktop supporting 1 to 5 report version 5
- **AND** the crate's `NEW_THREAD_SINCE_VERSION` is 4, its `PROJECT_ACTIONS_SINCE_VERSION` is 5, its `NEW_THREAD_OPTIONS_SINCE_VERSION` is 6, its `THREAD_MODEL_SINCE_VERSION` is 7, its `START_RETRY_SINCE_VERSION` is 8, its `ARCHIVE_SINCE_VERSION` is 9, its `BACKLOG_SINCE_VERSION` is 10, its `NEW_PROJECT_SINCE_VERSION` is 11, its `QUEUE_SINCE_VERSION` is 12 and its `DECISIONS_SINCE_VERSION` is 13
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol versions overlapping_ranges_agree_on_the_highest_common_version`

#### Scenario: Disjoint ranges give an incompatible-version result naming both ranges

- **WHEN** a phone supporting versions 1 to 1 presents a valid pairing secret to a desktop supporting versions 2 to 3
- **THEN** the desktop's result is incompatible-version with its own range 2 to 3 and the phone's range 1 to 1, and the phone's result is incompatible-version with its own range 1 to 1 and the desktop's range 2 to 3
- **AND** no session opens, and the pairing secret can still be used afterwards
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol versions disjoint_ranges_give_incompatible_version_naming_both_ranges`

### Requirement: The pairing payload has a stable text form that fits in a QR code

A pairing payload SHALL hold the relay URL (1 to 200 bytes), the room id (1 to 64 characters from `A-Z`, `a-z`, `0-9`, `-` and `_`), the desktop's 32-byte public key and the 16-byte pairing secret. Its text form SHALL be `PIR:` followed by unpadded RFC 4648 base32 of a binary layout that starts with a format byte of value 1. The text SHALL use only characters of the QR alphanumeric mode. Decoding the text SHALL give back the same payload.

#### Scenario: The payload round-trips and fits in a small QR code

- **WHEN** a payload with the relay URL `wss://pi-relay.kirsteins.me` and a 43-character room id is encoded, and a payload with a 200-byte relay URL and a 64-character room id is encoded
- **THEN** decoding each text gives back an equal payload
- **AND** encoded as a QR code at error correction level M, the first fits in version 8 or lower and the second in version 14 or lower
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol payload pairing_payload_round_trips_and_fits_in_a_qr_code`

### Requirement: The message envelope is defined once in Rust and its TypeScript and Swift types are generated

The crate SHALL define the handshake messages, the envelope and the projection types in one Rust source file. The envelope SHALL have the variants presence, subscribe, state snapshot, state change, page request, transcript page, section request, section page, command, command result, push registration, image request, image page and image missing. New fields SHALL be optional. Generated TypeScript and Swift types SHALL be committed, and a test SHALL fail when they differ.

#### Scenario: The committed generated types match the Rust types

- **WHEN** the test generates TypeScript and Swift from the envelope source file
- **THEN** the output equals the committed TypeScript file and the committed Swift file byte for byte
- **AND** the TypeScript output names every envelope variant, both handshake message types and the projection types `Project`, `ThreadSummary`, `ThreadStatus`, `TranscriptEntry`, `EntryKind`, `TranscriptPage`, `StateSnapshot`, `StateChange`, `ThreadAction`, `Card`, `CardClose`, `QuestionEntry`, `SectionPage`, `ToolCall`, `ImageSource` and `ImagePage`
- **AND** a `TranscriptEntry`, a `StateSnapshot` and a `StateChange` serialized before this change deserialize unchanged, and serialize back to the same JSON
- **AND** a `TranscriptEntry` with `images`, `tool` and `worked_ms` set, an `image_request` for an attachment, an `image_request` for a file, an `image_page` and an `image_missing` serialize to the exact JSON written in the test, and that JSON reads back equal
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol generated generated_types_match_the_rust_envelope`

### Requirement: The crate README documents the protocol and the threat model

The crate SHALL have a `README.md` that documents the protocol (pairing payload, handshake, version negotiation, frames, envelope and how it grows, and the projection) and the threat model, with one section on what the relay can see and one on what it cannot see.

#### Scenario: The README has the protocol and threat model sections

- **WHEN** the test reads the crate's `README.md`
- **THEN** it has the headings `## Protocol`, `### Projection`, `## Threat model`, `### What the relay can see` and `### What the relay cannot see`, and each has text under it
- **AND** the text under `### Projection` names `subscribe`, `state_snapshot`, `state_change`, `page_request`, `transcript_page`, `command` and `command_result`, and the fields `seq` and `base`
- **AND** a README whose `### Projection` section lacks one of these names, or has no such section, fails the check
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol readme readme_documents_the_protocol_and_threat_model`

### Requirement: The phone may send its name in the handshake

`Hello` SHALL have an optional `name`. The crate SHALL offer `initiate_with_name`, which puts the name in the first handshake message, and `initiate` SHALL be `initiate_with_name` with no name. The desktop's `Accepted` result SHALL carry the name as the phone sent it. A `Hello` without a name SHALL serialize with no `name` key, so a phone that sends no name sends the same bytes as before this change.

#### Scenario: The phone's name reaches the desktop, and a phone without a name sends the old bytes

- **WHEN** one phone pairs with `initiate_with_name` and the name "Ana's iPhone", and another phone pairs with `initiate`, and the desktop's `respond` reads the first message of each
- **AND** `initiate` and `initiate_with_name` with no name run with the phone key `[3; 32]`, the desktop key `[2; 32]`, the secret `[5; 16]`, the versions 1 to 1 and the seed `[9; 32]`
- **THEN** the first `Accepted` has the name "Ana's iPhone" and the second has no name
- **AND** both first messages equal, byte for byte, the first message that `initiate` made with the same inputs before this change (at `jk` commit `0f0f7a89`), recorded in the test as hex
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol pairing the_phone_name_reaches_the_desktop_in_the_handshake`

### Requirement: A thread summary may carry the model and the thinking level

`ThreadSummary` SHALL have the optional fields `model` (the label `<provider>:<model id>`) and `thinking_level`. Both SHALL default to none when they are missing from the JSON and SHALL be left out of the JSON when they are none. The protocol version SHALL NOT change.

#### Scenario: The fields are optional and round trip

- **WHEN** a summary JSON without `model` and `thinking_level` is parsed, and summaries with and without both fields are written to JSON and read back
- **THEN** the parse succeeds with both fields none, a summary without them writes no `model` or `thinking_level` key, and a summary with "claude-bridge:claude-opus-5-5" and "medium" reads back equal
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol summary thread_summary_model_and_thinking_level_are_optional`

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

### Requirement: A thread summary carries optional task and workflow fields

`ThreadSummary` SHALL have these optional fields: `rolled_up_running`, `task_lead`, `task_threads`, `workflow_thread` and `workflow_threads`. A pill (`TaskThread`) SHALL have `id`, `label`, `status`, `needs_you` and the optional fields `rolled_up_running` and `provider`. `provider` is the provider id of the pill's thread, for example "claude-bridge". Each optional field SHALL be left out of the JSON when it is empty or false, so a summary without them reads and writes as before.

#### Scenario: Task and workflow fields round-trip and a summary without them is unchanged

- **WHEN** a test serializes and deserializes a `ThreadSummary` with `task_lead` "w:lead"; one whose `task_threads` holds "Lead" (idle, not needing the user) and "Designer" (running, needing the user, `provider` "claude-bridge"); and one with `rolled_up_running` true, `workflow_thread` "w:flow" and `workflow_threads` holding "Workflow" and "TASK-9.1" (idle, `rolled_up_running` true)
- **AND** it deserializes the JSON `{"id":"t1","project_id":"p1","title":"Add a banner","status":"idle","needs_you":false}` and serializes it again
- **THEN** every summary with the new fields comes back equal, with the fields in the JSON under those names
- **AND** the "Lead" pill's JSON has no `provider` key
- **AND** the summary without them has `rolled_up_running` false, no `task_lead` or `workflow_thread`, empty `task_threads` and `workflow_threads`, and serializes to the same JSON byte for byte
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol generated thread_summaries_carry_task_fields_and_read_without_them`

### Requirement: The envelope carries thread starts, project capabilities and project icons

The envelope SHALL have a `start_thread` message with `id`, `project`, `environment` (`local` or `worktree`), `kind` (`spec`, `freeform`, else `unknown`) and `text`. `command_result` SHALL have an optional `thread`. `Project` SHALL have the optional fields `offers_worktree`, `offers_process` and `icon`. `ImageSource` SHALL have a `project_icon` variant with `project` and `icon`. Each optional field SHALL be left out of the JSON when it is false or empty, so older JSON reads and writes as before.

#### Scenario: New thread messages have the documented JSON and older JSON is unchanged

- **WHEN** the test serializes and parses back a `start_thread` with id "c1", project "p", environment `worktree`, kind `freeform` and text "Build it"
- **THEN** it is `{"type":"start_thread","content":{"id":"c1","project":"p","environment":"worktree","kind":"freeform","text":"Build it"}}` and parses back equal
- **AND** the same message with `"kind":"spec"` parses to kind Lifecycle and serializes back to `"kind":"spec"`, and with `"kind":"plan"` parses to kind `unknown`
- **WHEN** the test serializes a `command_result` with id "c1", `ok` true and thread "w:s", a project with id "p", name "P", both offers true and icon "abc", and an `image_request` for thread "" with a `project_icon` source for project "p" and icon "abc" at offset 0 and attempt 1
- **THEN** they are `{"type":"command_result","content":{"id":"c1","ok":true,"thread":"w:s"}}`, `{"id":"p","name":"P","offers_worktree":true,"offers_process":true,"icon":"abc"}` and `{"type":"image_request","content":{"thread":"","image":{"type":"project_icon","content":{"project":"p","icon":"abc"}},"offset":0,"attempt":1}}`, and each parses back equal
- **AND** a project with both offers false and no icon is `{"id":"p","name":"P"}`, the project JSON `{"id":"p","name":"P","offers_task_kind":true}` parses to a project with both offers false, and a `command_result` with no thread is `{"type":"command_result","content":{"id":"c1","ok":false,"error":"No"}}`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol new_thread new_thread_messages_have_the_documented_json_and_older_json_is_unchanged`

### Requirement: The desktop seals a notice's title and reason for one phone

The desktop SHALL seal a notice's title and body for one paired phone and one thread id, so that only that phone can open it, and only for that thread. The key SHALL come from the two static pairing keys (X25519, then HKDF-SHA256 with the info `pi-gui-notice-v1`). The sealed value SHALL be the unpadded base64url of a random 12-byte nonce and the ChaCha20-Poly1305 output, with the thread id as associated data. A title SHALL keep at most 80 characters and a body 240; a cut one ends with `...`.

#### Scenario: A notice sealed by the desktop opens with the phone's stored pairing, and only for its thread

- **WHEN** a phone core pairs with the fake desktop and stores its pairing bytes P, and the desktop seals the title "Fix login" and the body "Approve the design?" for that phone and the thread `w1:s1` with a nonce of twelve bytes of value 1
- **THEN** the fixture `apps/ios/PiUITests/Fixtures/sealed-notice.json` holds exactly the standard base64 of P as `pairing`, `w1:s1` as `thread`, that sealed value as `sealed`, "Fix login" as `title` and "Approve the design?" as `body`
- **AND** the sealed value opens with the phone's key to that title and body, and opens to nothing for the thread `w2:s2` or with another phone's key
- **WHEN** the desktop seals a title of 100 characters and a body of 300 characters for the same phone and thread
- **THEN** it opens to a title of 80 characters and a body of 240 characters, each the first characters of the original followed by `...`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core push a_sealed_notice_matches_the_phone_fixture`

### Requirement: The envelope carries project header actions, script lists and run output

The envelope SHALL have `project_command`, `scripts_request`, `scripts`, `watch_run`, `run_output` and `run_missing`, with the fields of design.md, decision 1. `command_result` SHALL have an optional `run`, and `Project` SHALL have the optional fields `offers_run` and `offers_remove_worktree`. Each optional field SHALL be left out of the JSON when it is false, none or empty, so older JSON reads and writes as before.

#### Scenario: Project action messages have the documented JSON and older JSON is unchanged

- **WHEN** the test serializes and parses back a `project_command` with id "c1" and project "p" for each of the seven actions (`rename` "New", `hide_icon`, `detect_icon`, `remove_worktree`, `remove`, `run_script` "root:dev" and `stop_run` "run-a"), a `scripts_request` for "p", a `scripts` for "p" with folder "pi-gui", branch "main" and the group "package.json" holding "root:dev" ("dev", "vite", run "run-a") and "root:build" ("build", "tsc -b"), a `scripts` for "nope" with folder "" and the error "Unknown project", a `watch_run` with run "run-a" and one with no run, a `run_output` for "run-a" named "dev" with command "pnpm run dev", state `failed`, end label "Exit code 3", text "done\n" and `replace` true, a `run_missing` for "gone", a `command_result` "c1" with `ok` true and run "run-a", and a project "p" named "P" with both new offers true
- **THEN** each one equals its JSON string in design.md, decision 1, and parses back equal
- **AND** a project "p" named "P" with no offers and no icon is `{"id":"p","name":"P"}`, and a `command_result` "c1" with `ok` true and neither thread nor run is `{"type":"command_result","content":{"id":"c1","ok":true}}`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol project_actions project_action_messages_have_the_documented_json_and_older_json_is_unchanged`

### Requirement: The envelope carries New thread options, start picks and start uploads

The envelope SHALL have `new_thread_options_request` and `new_thread_options`. `start_thread` SHALL have the optional fields `model`, `thinking_level` and `attachments`, and `upload_start` an optional `thread`. Each optional field SHALL be left out of the JSON when it is empty, so older JSON reads and writes as before. Fields and JSON are in design.md, decision 1.

#### Scenario: New thread options and start uploads have the documented JSON and older JSON is unchanged

- **WHEN** the test serializes and parses back the five messages of design.md, decision 1: the options request, the options with one model, the options with nothing, the `start_thread` with a model, a thinking level and two attachments, and the `upload_start` with no thread
- **THEN** each one equals its JSON string in design.md, decision 1, and parses back to the same value
- **AND** the `start_thread` with id "c1", project "p", environment `worktree`, kind `freeform`, text "Build it" and no picks is still `{"type":"start_thread","content":{"id":"c1","project":"p","environment":"worktree","kind":"freeform","text":"Build it"}}`
- **AND** an `upload_start` with thread "t" is `{"type":"upload_start","content":{"upload":"c1-0","command":"c1","thread":"t","kind":"file","name":"n.txt","size":3}}`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol new_thread new_thread_options_and_start_uploads_have_the_documented_json`

### Requirement: The protocol README states the compatibility policy and links the threat model

`crates/pi-remote-protocol/README.md` SHALL have a "Compatibility policy" section that names the current `SUPPORTED_VERSIONS` range and states the policy: every release keeps every older protocol version, and the minimum is raised only for a change that cannot be made backward compatible, and only to a version that shipped in an earlier release of both the app and the desktop. Its "Threat model" section SHALL link the full threat model in `docs/remote-threat-model.md`.

#### Scenario: The README states the policy and the current range, and links the threat model

- **WHEN** the readme test reads `crates/pi-remote-protocol/README.md`
- **THEN** it has a level-3 heading "Compatibility policy" with text under it
- **AND** that text contains `SUPPORTED_VERSIONS`, the words "versions <min> to <max>" built from `SUPPORTED_VERSIONS.min` and `SUPPORTED_VERSIONS.max` (today "versions 1 to 4"), and the three phrases "every older protocol version", "backward compatible" and "earlier release of both the app and the desktop"
- **AND** the README does not contain the text "version 1 only"
- **AND** the text of its level-2 "Threat model" section contains the link target `../../docs/remote-threat-model.md`
- **AND** the same check fails for a copy of the README whose "Compatibility policy" text names "versions 1 to 3" instead, and for a copy without the "Compatibility policy" heading
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol readme readme_states_the_compatibility_policy_and_the_supported_range`

### Requirement: The relay cannot change the version ranges

The version ranges travel inside the encrypted and authenticated handshake messages. A relay that changes a handshake message SHALL NOT be able to make the two sides agree on another version: the changed message SHALL be refused.

#### Scenario: A changed hello or reply is refused

- **WHEN** a phone with range 1 to 4 starts a pairing with a desktop with range 1 to 4, and the test flips one bit in the last byte of the phone's first handshake message before the desktop's `respond` reads it
- **THEN** `respond` returns no reply and the refusal `Handshake`, and the device registry is unchanged
- **AND** when the phone starts again with a new seed, the desktop accepts the unchanged first message, and the test flips one bit in the last byte of the desktop's reply, the phone's `finish` returns `InitiatorError::Handshake`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol versions a_relay_cannot_change_the_version_ranges`

### Requirement: Snapshots and changes may carry the subscribed thread's intent

Snapshots and changes SHALL be able to carry the open thread's intent: its kind (`understanding`, `unconfirmed`, `message` or `empty`) and its text. A message without an intent SHALL read and write exactly as before, so the protocol version SHALL NOT change.

#### Scenario: The intent round-trips and a snapshot without it is unchanged

- **WHEN** a test serializes and deserializes a `state_snapshot` whose `intent` is `{ kind: understanding, text: "## Goal" }`, a `state_change` whose `intent` is `{ kind: empty }`, and deserializes the JSON `{"type":"state_snapshot","content":{"seq":1,"projects":[],"threads":[]}}` and serializes it again
- **THEN** both messages with an intent come back equal; the snapshot's JSON has `"intent":{"kind":"understanding","text":"## Goal"}` and the change's JSON has `"intent":{"kind":"empty"}`
- **AND** the snapshot without an intent has `intent` absent and serializes to the same JSON byte for byte
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol intent the_intent_round_trips_and_a_snapshot_without_it_is_unchanged`

### Requirement: The envelope carries thread model options and model and thinking picks

The envelope SHALL have `thread_model_options_request` and `thread_model_options`. `ThreadAction` SHALL have `set_model` and `set_thinking_level`. An empty list in `thread_model_options` SHALL be left out of the JSON. Fields and JSON are in design.md, decision 1.

#### Scenario: Thread model options and picks have the documented JSON

- **WHEN** the test serializes and parses back the five messages of design.md, decision 1: the options request, the options with one model and two levels, the options with nothing, the `command` with `set_model`, and the `command` with `set_thinking_level`
- **THEN** each one equals its JSON string in design.md, decision 1, and parses back to the same value
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol thread_model thread_model_options_and_picks_have_the_documented_json`

### Requirement: A thread summary may carry a workflow's progress text

`ThreadSummary` SHALL have an optional `workflow_progress` text. The desktop sets it only on an epic workflow thread. It SHALL be left out of the JSON when it is absent, so a summary without it reads and writes as before. Adding it SHALL not change the protocol version.

#### Scenario: The progress text round-trips and a summary without it is unchanged

- **WHEN** a test serializes and deserializes a `ThreadSummary` with `workflow_progress` "2 of 7 merged - 1 needs you - 1 failed - 1 running"
- **AND** it deserializes the JSON `{"id":"t1","project_id":"p1","title":"Add a banner","status":"idle","needs_you":false}` and serializes it again
- **THEN** the summary with the text comes back equal, and its JSON has the key `workflow_progress` with that text
- **AND** the summary without it has no `workflow_progress` and serializes to the same JSON byte for byte
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol generated thread_summaries_carry_workflow_progress_and_read_without_it`

### Requirement: The envelope carries the backlog messages

The envelope SHALL have `backlog_projects_request`, `backlog_projects`, `backlog_watch`, `backlog_list`, `backlog_task_request` and `backlog_task_detail`. Empty lists, absent optional fields and false flags SHALL be left out of the JSON. Fields and JSON are in design.md, decision 2.

#### Scenario: The backlog messages have the documented JSON

- **WHEN** the test serializes and parses back the ten messages of design.md, decision 2: the projects request, the projects with one project, the projects with none, a watch with a project, a watch with none, a list page with two tasks, a list page with a problem, a task request, a task detail with every field, and a task detail with a problem
- **THEN** each one equals its JSON string in design.md, decision 2, and parses back to the same value
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol backlog backlog_messages_have_the_documented_json`

### Requirement: Thread summaries and pills carry an optional quiet mark

`ThreadSummary` and `TaskThread` SHALL have the field `quiet_mark: Option<QuietMark>`, with `#[serde(default, skip_serializing_if = "Option::is_none")]`. `QuietMark` SHALL be a typeshare struct with `kind: QuietKind` (wire "ci" or "sleeping"), `rolled_up: bool` (left out when false), and `wakes_at: Option<String>` (an ISO 8601 time, left out when absent). The protocol version SHALL not change: a reader that does not know the field ignores it, and a summary without it reads as `None`.

#### Scenario: quiet_mark round-trips, is left out when absent, and old readers ignore it

- **WHEN** a `ThreadSummary` with `quiet_mark` kind `Sleeping`, `rolled_up` false and `wakes_at` "2026-12-24T14:30:00.000Z" is serialized
- **THEN** its JSON holds `"quiet_mark":{"kind":"sleeping","wakes_at":"2026-12-24T14:30:00.000Z"}` and reads back equal
- **AND** a `TaskThread` with kind `Ci` and `rolled_up` true serializes to JSON holding `"quiet_mark":{"kind":"ci","rolled_up":true}` and reads back equal
- **AND** with `None` neither JSON has a `quiet_mark` key
- **WHEN** the JSON `{"id":"t","project_id":"p","title":"T","status":"idle","needs_you":false}` is read
- **THEN** it reads as a summary with `quiet_mark` `None`
- **WHEN** a `state_snapshot` message body whose thread and whose `task_threads` pill hold a `quiet_mark` is read into test-only structs that copy the summary and pill fields of the previous protocol, without `quiet_mark`
- **THEN** it reads without an error
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol summary quiet_marks_round_trip_and_old_readers_ignore_them`

### Requirement: The envelope carries New project options and the create project command

The envelope SHALL have `new_project_options_request` (no content), `new_project_options` with a list `folders`, and `create_project` with `id`, `base_folder`, `name` and `text`. A folder SHALL have `path`, an optional list `projects` and an optional `project_count`. Empty lists and a zero count SHALL be left out of the JSON. A `create_project` without a required field, or with a field of the wrong type, SHALL NOT parse. Fields and JSON are in design.md, decision 1.

#### Scenario: New project messages have the documented JSON

- **WHEN** the test serializes and parses back the four messages of design.md, decision 1: the options request, the options with two folders, the options with no folder, and the `create_project`
- **THEN** each one equals its JSON string in design.md, decision 1, and parses back to the same value
- **AND** `{"type":"create_project","content":{"id":"s-x","base_folder":"/a","text":"t"}}` (no `name`) and `{"type":"create_project","content":{"id":"s-x","base_folder":"/a","name":"n","text":7}}` do not parse as a `Message`, so `Session::decrypt` refuses such a frame like any other frame that does not decode
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol new_project new_project_messages_have_the_documented_json`

### Requirement: The envelope carries the open thread's queue and the queue actions

`StateSnapshot` SHALL have an optional `queue` list and `StateChange` an optional `queue` list of `QueuedMessage` items (`id`, `text`, `attachments`, `can_steer`, `can_edit`). `ThreadAction` SHALL have `steer_queued { message }`, `edit_queued { message, text }` and `remove_queued { message }`, sent in the existing `command` message. The actions need protocol version 12.

#### Scenario: The queue and the queue actions have the documented JSON

- **WHEN** the test serializes `steer_queued` for message "q1", `edit_queued` for "q1" with text "new" and `remove_queued` for "q1" as commands with id "c1" and thread "t", a snapshot with seq 1 and one queued message `{ id: "q1", text: "hi", attachments: 2, can_steer: true, can_edit: false }`, and a change with seq 2, base 1 and an empty queue, and parses each JSON back
- **THEN** the actions are `{"type":"steer_queued","content":{"message":"q1"}}`, `{"type":"edit_queued","content":{"message":"q1","text":"new"}}` and `{"type":"remove_queued","content":{"message":"q1"}}`
- **AND** the snapshot's `queue` is `[{"id":"q1","text":"hi","attachments":2,"can_steer":true}]`, and the change has `"queue":[]`
- **AND** each JSON parses back to an equal value
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol queue queue_and_queue_actions_have_the_documented_json`

### Requirement: Snapshots and changes may carry the subscribed workflow thread's board

Snapshots and changes SHALL be able to carry the board of the open workflow thread as `workflow`. The board holds the parent task, the counts and slots, the attention list, the steps with their rows, and the design approvals. Each row's status is a kind (`done`, `failed`, `needs_you`, `running`, `queued` or `waiting`) and a status text. A message without a board SHALL read and write exactly as before, so the protocol version SHALL NOT change. Fields and JSON are in design.md, Decision 3.

#### Scenario: The board round-trips and a snapshot without it is unchanged

- **WHEN** a test serializes and deserializes a `state_snapshot` whose `workflow` has the parent task "TASK-1", one attention item, one step named "Step 1" with one row (task "TASK-1.1", kind `needs_you`, label "Needs you", lead "ws:lead") and one row without error or lead, and one approval; and a `state_change` whose `workflow` has no attention item, no approval and a step with an empty `after`; and deserializes the JSON `{"type":"state_snapshot","content":{"seq":1,"projects":[],"threads":[]}}` and serializes it again
- **THEN** both messages with a board come back equal
- **AND** the snapshot's JSON has the row `{"task_id":"TASK-1.1","title":"First","kind":"needs_you","label":"Needs you","lead":"ws:lead"}`, and the row without error or lead has neither key
- **AND** the change's board JSON has no `attention`, `approvals` or `after` key
- **AND** the snapshot without a board has `workflow` absent and serializes to the same JSON byte for byte
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol workflow_board the_board_round_trips_and_a_snapshot_without_it_is_unchanged`

### Requirement: The envelope carries decision entries and decision settings at version 13

`SUPPORTED_VERSIONS` SHALL be 1 to 13, and `DECISIONS_SINCE_VERSION` SHALL be 13. The envelope SHALL have the entry kind `decision` with an optional `decision` field on a transcript entry, the messages `thread_decisions_request`, `thread_decisions`, `project_decisions_request` and `project_decisions`, the thread action `set_decision` and the project action `set_decision_default`, with the JSON given in design.md, decision 7.

#### Scenario: Decision messages have the documented JSON

- **WHEN** the test serializes a transcript entry with index 3, kind `decision`, the text `Picked "Disk" on "Which store?"`, streaming false and a decision for `question` labelled "Questions", decided by `lead`, with the what `Picked "Disk" on "Which store?"`, the why "The spec names disk.", the cost "None." and the impact "Data survives a restart."
- **THEN** it is `{"index":3,"kind":"decision","text":"Picked \"Disk\" on \"Which store?\"","streaming":false,"decision":{"decision_type":"question","label":"Questions","decided_by":"lead","what":"Picked \"Disk\" on \"Which store?\"","why":"The spec names disk.","cost":"None.","impact":"Data survives a restart."}}`
- **WHEN** the test serializes a decision for `design` labelled "Design and plan approval", decided by `workflow_lead`, with the subtask "TASK-1.2 Second", the what "Approved: Approve design: A", the why "It matches the epic.", the cost "None." and the impact "TASK-1.2 starts its build."
- **THEN** it is `{"decision_type":"design","label":"Design and plan approval","decided_by":"workflow_lead","subtask":"TASK-1.2 Second","what":"Approved: Approve design: A","why":"It matches the epic.","cost":"None.","impact":"TASK-1.2 starts its build."}`
- **WHEN** the test serializes a `thread_decisions_request` for thread "w:s", a `thread_decisions` for "w:s" with the rows `question` "Questions" `ask` not pinned and `done` "Done" `lead` pinned, a `project_decisions_request` for project "p", and a `project_decisions` for "p" with the row `question` "Questions" `lead` not pinned
- **THEN** they are `{"type":"thread_decisions_request","content":{"thread":"w:s"}}`, `{"type":"thread_decisions","content":{"thread":"w:s","rows":[{"decision_type":"question","label":"Questions","value":"ask"},{"decision_type":"done","label":"Done","value":"lead","pinned":true}]}}`, `{"type":"project_decisions_request","content":{"project":"p"}}` and `{"type":"project_decisions","content":{"project":"p","rows":[{"decision_type":"question","label":"Questions","value":"lead"}]}}`
- **WHEN** the test serializes a `command` with id "c1", thread "w:s" and the action `set_decision` for `done` with the value `default`, and a `project_command` with id "c2", project "p" and the action `set_decision_default` for `merge` with the value `lead`
- **THEN** they are `{"type":"command","content":{"id":"c1","thread":"w:s","action":{"type":"set_decision","content":{"decision_type":"done","value":"default"}}}}` and `{"type":"project_command","content":{"id":"c2","project":"p","action":{"type":"set_decision_default","content":{"decision_type":"merge","value":"lead"}}}}`
- **AND** every string above parses back equal to the value it came from
- **AND** `SUPPORTED_VERSIONS` is 1 to 13 and `DECISIONS_SINCE_VERSION` is 13
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol decisions decision_messages_have_the_documented_json`

### Requirement: The envelope carries a thread archive action

`ThreadAction` SHALL have the unit variant `archive`, sent in the existing `command` message. It needs protocol version 9.

#### Scenario: The archive command has the documented JSON

- **WHEN** the test serializes a `command` with id "c1", thread "t" and the `archive` action, and parses the JSON back
- **THEN** the JSON is `{"type":"command","content":{"id":"c1","thread":"t","action":{"type":"archive"}}}`, and it parses back to an equal value
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol archive archive_command_has_the_documented_json`

### Requirement: The envelope carries the merge queue and its actions

`StateSnapshot` SHALL have an optional `merge_queue` list and `StateChange` an optional `merge_queue` list of `MergeLane` items (`id`, `label`, `activity`, optional `paused_text`, `entries`). A `MergeEntry` SHALL have `thread`, `title`, optional `position`, `head`, `step_text` and `step_since`. `ThreadSummary` SHALL have an optional `merge_status`. `ThreadAction` SHALL have `leave_merge_queue` and `Message` `resume_merge_lane { id, lane }`. They need protocol version 14.

#### Scenario: The merge queue and its actions have the documented JSON

- **WHEN** the test serializes `leave_merge_queue` as a command with id "c1" and thread "w1:a", `resume_merge_lane` with id "c2" and lane "acme/old:jk", a snapshot with seq 1 whose `merge_queue` holds one lane `{ id: "acme/widgets:jk", label: "acme/widgets into jk", activity: active, entries: [{ thread: "w1:a", title: "A", position: 1, head: true, step_text: "Updating the branch", step_since: "2026-12-26T10:00:00.000Z" }, { thread: "w1:e", title: "E", position: none, head: false, step_text: "Fixing CI", step_since: "2026-12-26T09:00:00.000Z" }] }`, a thread summary with `merge_status` "Approved for merge - updating with base", and a change with seq 2, base 1 and an empty `merge_queue`, and parses each JSON back
- **THEN** the action is `{"type":"leave_merge_queue"}`, and the resume message is `{"type":"resume_merge_lane","content":{"id":"c2","lane":"acme/old:jk"}}`
- **AND** the snapshot's `merge_queue` is `[{"id":"acme/widgets:jk","label":"acme/widgets into jk","activity":"active","entries":[{"thread":"w1:a","title":"A","position":1,"head":true,"step_text":"Updating the branch","step_since":"2026-12-26T10:00:00.000Z"},{"thread":"w1:e","title":"E","head":false,"step_text":"Fixing CI","step_since":"2026-12-26T09:00:00.000Z"}]}]`, and the change has `"merge_queue":[]`
- **AND** the summary has `"merge_status":"Approved for merge - updating with base"`, and a summary without one has no `merge_status` key
- **AND** a paused lane serializes `"activity":"paused"` and its `paused_text`, a lane with no `paused_text` has no `paused_text` key, and a snapshot with no lanes has no `merge_queue` key
- **AND** each JSON parses back to an equal value, and `MERGE_QUEUE_SINCE_VERSION` is 14
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol merge_queue merge_queue_and_its_actions_have_the_documented_json`

### Requirement: The envelope carries the Sub-thread cards type and the raising thread's label at version 15

`SUBTHREAD_CARDS_SINCE_VERSION` SHALL be 15. `DecisionType` SHALL keep the variant `subthread_card`, which needs version 15: a desktop no longer sends it in a decision row, and a phone still reads it in a decision entry saved under it and in the rows of an older desktop. The protocol version SHALL NOT change for this. `Card` and `QuestionEntry` SHALL have an optional `from`: the label of the worker or helper thread that raised the card. A peer that does not know `from` ignores it.

#### Scenario: The Sub-thread cards type and the raising thread's label have the documented JSON

- **WHEN** the test serializes the decision type `subthread_card`, a decision row for it labelled "Sub-thread cards" with the value `ask`, as an older desktop sends it, a `Card` with id "q1", thread "w:r", from "Reviewer", heading "Allow a forced git command?", the options "Allow once" and "Refuse" and close `dismiss`, a `QuestionEntry` with id "q1", from "Reviewer" and the outcome "Allow once", and the same card and entry without `from`
- **THEN** they are `"subthread_card"`, `{"decision_type":"subthread_card","label":"Sub-thread cards","value":"ask"}`, `{"id":"q1","thread":"w:r","from":"Reviewer","heading":"Allow a forced git command?","options":["Allow once","Refuse"],"close":"dismiss"}` and `{"id":"q1","from":"Reviewer","outcome":"Allow once"}`, and the two without `from` have no `from` key
- **AND** every string above parses back equal to the value it came from
- **AND** `SUPPORTED_VERSIONS` includes 15 and `SUBTHREAD_CARDS_SINCE_VERSION` is 15
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol subthread_cards subthread_cards_and_the_raising_thread_label_have_the_documented_json`

### Requirement: The envelope carries message ids from version 16

`SUPPORTED_VERSIONS` SHALL include 16, and `MESSAGE_ID_SINCE_VERSION` SHALL be 16. From this version the command id of `send`, `steer` and `queue` SHALL be the message id, and a desktop SHALL answer a repeated id like the first one without a second send. `TranscriptEntry` SHALL have an optional `message_id`. The README SHALL describe this.

#### Scenario: Message ids have the documented JSON and older JSON is unchanged

- **WHEN** the test serializes a user `TranscriptEntry` with index 0, the text "hi" and the `message_id` "m-0123456789abcdef0123456789abcdef", and the same entry without a `message_id`
- **THEN** the first is `{"index":0,"kind":"user","text":"hi","streaming":false,"message_id":"m-0123456789abcdef0123456789abcdef"}`, and the second has no `message_id` key
- **AND** both parse back to equal values
- **AND** `SUPPORTED_VERSIONS` includes 16 and `MESSAGE_ID_SINCE_VERSION` is 16
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol message_ids message_ids_have_the_documented_json`

### Requirement: The envelope carries MCP waits and their actions from version 17

`SUPPORTED_VERSIONS` SHALL include 17, and `MCP_WAITS_SINCE_VERSION` SHALL be 17. From this version `StateSnapshot` and `StateChange` SHALL carry the thread's MCP waits in `mcp_waits`, each with its server, its state, and an optional error and sign-in link. `ThreadAction` SHALL have `mcp`, which names the wait and one of five actions: `sign_in`, `cancel_sign_in`, `finish_sign_in`, `check_again` and `skip`. The README SHALL describe this.

#### Scenario: MCP waits and their actions have the documented JSON

- **WHEN** the test serializes a wait with id "m1", server "github", state `sign_in_open` and the link `{ url: "https://a.test/authorize?state=s1", redirect: "http://127.0.0.1:5000/callback" }`, a wait with id "m2", server "down", state `failed` and the error "refused", the action `mcp` for "m1" with `sign_in`, and the same with `finish_sign_in` and the redirect "http://127.0.0.1:5000/callback?code=c0de&state=s1"
- **THEN** they are `{"id":"m1","server":"github","state":"sign_in_open","sign_in":{"url":"https://a.test/authorize?state=s1","redirect":"http://127.0.0.1:5000/callback"}}`, `{"id":"m2","server":"down","state":"failed","error":"refused"}`, `{"type":"mcp","content":{"wait":"m1","action":{"type":"sign_in"}}}` and `{"type":"mcp","content":{"wait":"m1","action":{"type":"finish_sign_in","content":{"redirect":"http://127.0.0.1:5000/callback?code=c0de&state=s1"}}}}`
- **AND** a snapshot with no wait has no `mcp_waits` key, a change with an empty list has `"mcp_waits":[]`, and each JSON parses back to an equal value
- **AND** `SUPPORTED_VERSIONS` includes 17 and `MCP_WAITS_SINCE_VERSION` is 17
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol mcp_waits mcp_waits_and_their_actions_have_the_documented_json`

### Requirement: A message never shows a sign-in redirect in its debug text

The debug text of a message SHALL NOT show the `redirect` of `finish_sign_in`.

#### Scenario: The debug text of a message hides the redirect

- **WHEN** a command message with `finish_sign_in` and the redirect "http://127.0.0.1:5000/callback?code=c0de&state=s1" is printed with `{:?}` and `{:#?}`
- **THEN** neither text contains "c0de" or "callback", and both contain "RedirectUrl"
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol mcp_waits the_debug_text_of_a_message_hides_the_redirect`

### Requirement: Large images are asked for with a flag from version 18

`SUPPORTED_VERSIONS` SHALL be 1 to 18, and `LARGE_IMAGES_SINCE_VERSION` SHALL be 18. From this version `image_request` SHALL have an optional `large` flag, and an `image_page` at offset 0 with no data and a `total` above `MAX_IMAGE_BYTES` SHALL mean that the image is only sent when asked for with that flag. The README SHALL describe this and the copies.

#### Scenario: The large flag has the documented JSON and older JSON is unchanged

- **WHEN** the test serializes an `image_request` for thread "t", the file "/tmp/a.gif", offset 0 and attempt 1, once without `large` and once with `large` true
- **THEN** they are `{"type":"image_request","content":{"thread":"t","image":{"type":"file","content":{"path":"/tmp/a.gif"}},"offset":0,"attempt":1}}` and the same with `"large":true` at the end of `content`, and each parses back equal
- **AND** `SUPPORTED_VERSIONS` is 1 to 18 and `LARGE_IMAGES_SINCE_VERSION` is 18
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol large_images the_large_flag_has_the_documented_json`
