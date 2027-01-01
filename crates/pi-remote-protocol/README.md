# pi-remote-protocol

The end-to-end encrypted channel between the pi-gui desktop and a paired phone. The relay in between only forwards opaque binary frames. This crate is sans-IO: it does no networking, no file or keychain access, reads no clock and has no randomness of its own. The caller passes in bytes, the time and random seeds, and gets bytes and results back.

## Protocol

Two peers pair once with a QR code, then talk through Noise-encrypted JSON frames. The sections below describe each part.

### What the caller passes in

- A fresh random 32-byte seed for every handshake (`initiate` and `respond`). Never reuse a seed: it would reuse the ephemeral key and weaken the handshake. The crate cannot detect this.
- The 32 private-key bytes of a static key pair (`StaticKeypair::from_private`). The same call makes a new key (from random bytes) and restores a stored one.
- A 16-byte random pairing secret (`PairingSecret`) and its expiry.
- The current time as Unix time in milliseconds (`u64`).

### Pairing payload

The desktop shows a pairing payload in a QR code: relay URL (1 to 200 bytes), room id (1 to 64 characters from `A-Z a-z 0-9 - _`), the desktop public key (32 bytes) and the pairing secret (16 bytes). The room id is an opaque string chosen by the desktop. The text form is `PIR:` plus unpadded RFC 4648 base32 of this layout: format byte `1`, key, secret, room id length (1 byte), room id, relay URL length (1 byte), relay URL. Nothing may follow. Every character is in the QR alphanumeric set. The relay URL is the relay's base URL. The phone connects to `<relay URL without a trailing slash>/v1/rooms/<room id>/phone/<phone id>`, where the phone id is derived from the pairing secret: the first 16 bytes of SHA-256(`pi-remote-phone-id-v1\n` followed by the 16-byte secret), as unpadded base64url (22 characters; `PairingSecret::phone_id`). It is the same for every connection of one pairing and is not part of the payload. The payload has no expiry; the desktop keeps the expiry of the secret in its device registry.

### Handshake

The pattern is `Noise_IK_25519_ChaChaPoly_BLAKE2s` with the prologue `pi-remote-protocol`. The phone is the initiator and the desktop is the responder. The phone knows the desktop key from the QR code. There are two messages, one round trip. Each is one binary WebSocket message.

- The first message (phone to desktop) has the JSON of `Hello { versions, pairing_secret, name }` as its payload. The secret is unpadded base64url and is only present when pairing. The optional `name` is the phone's own name, which the desktop shows when it asks the user to allow the phone. The crate hands it over as sent, and the desktop cleans it.
- The reply (desktop to phone) has the JSON of `HelloReply`: `accepted { version }`, `incompatible { versions }` or `refused`.

`Hello` and `HelloReply` keep their fields in every version, because a peer must decode them before the version is agreed. They may only gain optional fields.

The desktop checks in this order and stops at the first failure:

1. The first message decrypts and decodes as `Hello`. If not, there is no reply and the registry is unchanged.
2. The version ranges overlap. If not, it replies `incompatible` and no secret is used up.
3. The phone key is not revoked. If it is, it replies `refused`.
4. If a secret is present, it must be outstanding and not expired. It is then used up and the phone key becomes known. Otherwise it replies `refused`.
5. If no secret is present, the phone key must be known. Otherwise it replies `refused`.

A refused phone learns nothing beyond "refused". The same handshake serves pairing and reconnect; a reconnect has no secret.

The first message can be replayed. A copy of a phone's earlier reconnect message is accepted again, and `respond` returns `Accepted` with a session. That session is useless to the attacker: only the real phone holds the ephemeral private key, so nobody else can read the reply or send a valid frame. A replayed pairing message is refused, because its secret is already used up. So `Accepted` does not prove that the phone is there now. The desktop has that proof only when the first frame from the phone decrypts with `Session::decrypt`. Treat the phone as connected only from that point.

### Version negotiation

The phone sends its range. The desktop replies with the highest version both support, and both sessions report it with `Session::version()`. When the ranges do not overlap, both sides get an incompatible-version result that names both ranges. This crate supports versions 1 to 20 (`SUPPORTED_VERSIONS`). See Compatibility policy.

### Compatibility policy

Every app and desktop release accepts every protocol version in `SUPPORTED_VERSIONS` of the crate it was built from. Today that is versions 1 to 20. The phone sends its range in `Hello`, and the desktop picks the highest version that both sides know.

- A release keeps every older protocol version. A new version raises only `SUPPORTED_VERSIONS.max`. So a new app works with an old desktop, and an old app works with a new desktop. A sender uses a message of a newer version only when `Session::version()` allows it (see Envelope).
- The minimum is raised only for a change that cannot be made backward compatible. It is then raised only to a version that shipped in an earlier release of both the app and the desktop. So a user who updates one side still overlaps with the last release of the other side.
- When the ranges do not overlap, the phone shows "Update needed" and says which side to update. A paired phone keeps its pairing and connects again by itself when the desktop comes back with a range that overlaps.
- The minimum has never been raised. Every release so far accepts version 1.

### Frames

After the handshake, each binary message is exactly one Noise transport message with no extra header. The nonce counts up by one per message, so a changed, replayed, early or foreign frame fails authentication. The first refused frame closes the session, and a closed session refuses everything. The caller reconnects. A frame that decrypts but is not a valid `Message` is refused too.

The largest plaintext is 65519 bytes. `encrypt` returns `TooLarge` for a longer message and leaves the session open.

### Envelope

Every handshake payload and message is JSON. Enums are adjacently tagged, for example `{"type":"command","content":{"id":"c1"}}`, with snake_case names. The messages are presence, subscribe, state snapshot, state change, page request, transcript page, command, command result and push registration. They are defined once in `src/envelope.rs`. The generated types are committed in `generated/`: `pi-remote-protocol.ts` for the desktop and `PiRemoteProtocol.swift` for Swift code that reads envelope JSON. A test fails when they are stale. To regenerate them:

```
PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-protocol --test generated
```

How the envelope grows:

- Decoders ignore unknown fields.
- A new field on an existing variant is optional or has a default.
- A new variant comes only with a new protocol version. A sender checks `Session::version()` before it sends one.

### Projection

The desktop is the source of truth. The phone mirrors a projection of it and sends commands. The messages are `subscribe`, `state_snapshot`, `state_change`, `page_request`, `transcript_page`, `section_request`, `section_page`, `command` and `command_result`. These variants are part of protocol version 1: no peer of version 1 is released yet. Version 2 adds `image_request`, `image_page` and `image_missing`. Version 3 adds `upload_start`, `upload_chunk`, `upload_ack` and `upload_result`, and an `attachments` list on `send`, `steer` and `queue`. Version 4 adds `start_thread`, `command_result.thread`, the `Project` fields `offers_worktree`, `offers_process` and `icon`, and the `project_icon` image source. The `kind` of `start_thread` is `spec` (Lifecycle) or `freeform`. Version 5 adds `project_command`, `scripts_request`, `scripts`, `watch_run`, `run_output` and `run_missing`, `command_result.run`, and the `Project` fields `offers_run` and `offers_remove_worktree`. Version 6 adds `new_thread_options_request` and `new_thread_options`, the optional `model`, `thinking_level` and `attachments` fields of `start_thread`, and an optional `thread` on `upload_start`. Version 7 adds `thread_model_options_request` and `thread_model_options`, and the `set_model` and `set_thinking_level` thread actions. Version 8 adds no message: a desktop of version 8 answers a repeated `start_thread` id with the first answer, so a phone may send a pending start again after a reconnect (`START_RETRY_SINCE_VERSION`). Version 9 adds the `archive` thread action. Version 10 adds `backlog_projects_request`, `backlog_projects`, `backlog_watch`, `backlog_list`, `backlog_task_request` and `backlog_task_detail` (`BACKLOG_SINCE_VERSION`). Version 11 adds the New project messages: `new_project_options_request`, `new_project_options` and `create_project`. Version 12 adds the open thread's queue and the queue actions. Version 13 adds decision entries and decision settings: the entry kind `decision` with the `decision` field of a transcript entry, `thread_decisions_request`, `thread_decisions`, `project_decisions_request` and `project_decisions`, the `set_decision` thread action and the `set_decision_default` project action (`DECISIONS_SINCE_VERSION`). Version 14 adds the `merge_queue` lanes of `state_snapshot` and `state_change`, the `merge_status` line of a thread summary, the `leave_merge_queue` thread action and the `resume_merge_lane` message (`MERGE_QUEUE_SINCE_VERSION`). Version 15 adds the `subthread_card` decision type (`SUBTHREAD_CARDS_SINCE_VERSION`) and an optional `from` on a card and on a question entry. A desktop no longer sends `subthread_card` in a decision row: a card of a worker or helper now has the type of its own row, or `question`. The variant stays, so that a phone can read a decision entry saved under it and the rows of an older desktop. Version 16 adds message ids (`MESSAGE_ID_SINCE_VERSION`): from this version the command id of `send`, `steer` and `queue` is the message id, `m-` and 32 lowercase hex characters, and a desktop answers a repeated id like the first one without a second send. A user entry of a transcript has an optional `message_id`, and a queued message's `id` is its message id. Version 17 adds the `mcp_waits` of `state_snapshot` and `state_change` and the `mcp` thread action (`MCP_WAITS_SINCE_VERSION`). Version 18 adds the optional `large` flag of `image_request` (`LARGE_IMAGES_SINCE_VERSION`), and changes what the desktop sends for an image (see Images). Version 19 adds the `pause` and `resume` thread actions and the optional `pause` and `pause_action` fields of a thread summary (`PAUSE_SINCE_VERSION`). Version 20 adds the `archive_request` and `archive_list` messages (`ARCHIVE_LIST_SINCE_VERSION`).

- Phone to desktop: `subscribe`, `page_request`, `section_request`, `command`. Desktop to phone: `state_snapshot`, `state_change`, `transcript_page`, `section_page`, `command_result`.
- The phone's first frame of every session is `subscribe`. The desktop answers every `subscribe` with a full `state_snapshot`. It includes `transcript`, the latest page of the subscribed thread, when `thread` is set. After that, changes carry a `transcript` part only for that thread.
- Every push has a `seq`. A change's `base` is the `seq` of the desktop's last push to this phone. The phone applies a change only when `base` equals the `seq` of its last applied push. Otherwise it ignores the change and sends one `subscribe`, and ignores further changes until a snapshot arrives. A snapshot is always applied. A snapshot whose list does not fit one message is followed at once by changes whose `seq` and `base` both equal the snapshot's `seq`. They carry the rest of the threads, the full project list and the order.
- Applying a change: `projects`, when present, replaces the project list. Each entry of `threads` replaces the thread with the same id in place, or is appended. Ids in `removed_threads` are removed. `thread_order`, when present, is the full new order; threads it does not name keep their relative order after the named ones. `transcript`, when its `thread` is the open thread, replaces every entry with `index >= start` by its `entries`; for any other thread it is ignored.
- Transcript entries are numbered from 0. In a page, `entries[i].index == start + i`. `page_request { thread, before }` asks for entries just before `before`; the desktop chooses the page size and answers `transcript_page` with entries up to `before - 1`. `start == 0` means there are no older entries.
- Cards: `cards` of a snapshot or change is the open question card of the subscribed thread (an empty list in a change means it closed); a transcript entry of kind `question` is a question record with its `sections`. `section_request { thread, question, section, offset }` gets a `section_page` with the text from that UTF-8 byte offset and the section's byte length as `total`. The `answer` action (an option index, a text, or both) and the `dismiss` action carry the card's id.
- MCP waits (version 17): `mcp_waits` of a snapshot or change lists the MCP servers the run of the subscribed thread waits for, each `{ id, server, state, error?, sign_in? }` (an empty list in a change means none is left). `state` is `needs_sign_in`, `starting`, `sign_in_open`, `on_mac`, `failed` or `checking`. `sign_in` is `{ url, redirect }` while a sign-in started on the phone is open: the phone opens `url` and catches the request to `redirect`, a loopback address. The `mcp` action `{ wait, action }` has `sign_in`, `cancel_sign_in`, `finish_sign_in { redirect }`, `check_again` and `skip`. The `redirect` of `finish_sign_in` is the caught address with the authorization code; the debug text of a message does not show it.
- Pause (version 19): a thread summary has `pause`, one of `pausing`, `paused` and `paused_disk` (a full disk paused the tree and the disk is still full), and `pause_action`, one of `pause`, `resume` and `resume_anyway`: the action the desktop's thread menu offers. Both are left out when there is nothing to say. The desktop sends them to every phone. The `pause` and `resume` thread actions do what the desktop's Pause and Resume do; `resume` also covers `resume_anyway`. The desktop refuses an action the thread does not offer at that moment.
- Archive list (version 20): the phone sends `archive_request`, and the desktop answers `archive_list` with `tasks`: the archived tasks and threads the user started, newest first, 100 at most. Each is `{ thread, title, project, archived_at }`, with `epic` for a subtask of an epic, `summary` (the task's length and disk space in a few words) and `report` (the lines of the task's closing report, its length first, without list marks) when the desktop wrote one, and `cleanup` (the thread's own account of what it cleaned up, word for word) when it gave one. The list holds no transcript.
- Disk size: a thread summary may have `disk_size`, the disk space of the thread's task as the desktop shows it, for example `"38 GB"`. The desktop sets it only for a task that takes a lot of space. It is optional and the protocol version does not change: a phone that does not know it skips it.
- Limits: `limits` of a snapshot or change is the list of provider limit lines the desktop wants shown, each `{ tone, title, detail }` with tone `error` or `warning` (an empty list in a change clears them). It is optional and the protocol version does not change: a peer that does not know it ignores it.
- Intent: `intent` of a snapshot or change is `{ kind, text }` for the subscribed thread, `kind` being `understanding`, `unconfirmed`, `message` or `empty`; `text` is markdown, cut to 16 KiB, and left out when empty. A change carries it only when it differs from the last one sent. It is optional and the protocol version does not change.
- Workflow: `workflow` of a snapshot or change is the board of the subscribed workflow thread: the parent task, the counts and slots, the attention items, the steps with their rows (each with a status kind, the desktop's status text, an optional error and an optional lead thread) and the design approvals (each with its lead thread and card id). A change carries it only when it differs from the last one sent. It is optional and the protocol version does not change.
- Images (version 2): a user entry's `images` lists its image attachment names; the phone sends `image_request { thread, image, offset }` only on a session of version 2 or higher. `image` is an `attachment` (`entry`, `index` among the image attachments) or a `file` (`path` the transcript refers to). The desktop answers with `image_page { thread, image, offset, total, data }`, `data` being standard base64 of the bytes from `offset`, as many as fit the plaintext limit; the phone asks for the next page at the offset after the bytes it has, until it has `total` bytes. An image over 4 MiB (`MAX_IMAGE_BYTES`), a missing or unreadable one, and one that is not a PNG, JPEG, GIF or WebP gets `image_missing`, which names the `offset` of the request it answers. A request carries an `attempt` number, and every `image_page` and `image_missing` echoes it; the phone ignores an answer whose attempt is not its current one. From version 18 (`LARGE_IMAGES_SINCE_VERSION`) the rules differ. A desktop on macOS sends a still image as a HEIC copy whose short side is at most 1320 pixels, never enlarged, with its orientation and transparency kept; it sends the original when that is animated, fits one page or is not larger than the copy, when the copy fails or takes over 10 seconds, and on other platforms. There is no 4 MiB limit: an image with more than `MAX_IMAGE_BYTES` to send is answered with one page at offset 0 with empty `data` and its `total`, and is sent in pages only for requests with `large` true. An image of 4 GiB or more gets `image_missing`. All pages of an image except the last hold the same number of bytes. The phone asks for the first page alone and then keeps up to 6 requests unanswered. The desktop answers the requests of one image in the order they came, sends at most 32 image pages at once and then at most 30 a second, and sends other messages without waiting for pages.
- Thread starts and project icons (version 4): the phone sends `start_thread { id, project, environment, kind, text }` (`environment` is `local` or `worktree`, `kind` is `spec` or `plan`) only on a session of version 4 or higher. The desktop answers with `command_result`, whose `thread` is the id of the thread it created. A project's icon is an `image_request` with a `project_icon` source (`project`, `icon`) and the thread ""; the answers are `image_page` and `image_missing` as for other images.
- Project headers (version 5): the phone sends `project_command { id, project, action }` (`action` is `rename`, `hide_icon`, `detect_icon`, `remove_worktree`, `remove`, `run_script` or `stop_run`), `scripts_request { project }` and `watch_run { run }` (no `run` follows no run) only on a session of version 5 or higher. The desktop answers a command with `command_result`, whose `run` is the run a `run_script` started. It sends `scripts`, `run_output` and `run_missing` only as answers: `scripts` lists a project's scripts or says why it cannot, `run_output` carries the header of the watched run and its output (`replace` true replaces all output the phone holds), and `run_missing` says the run does not exist. Run output is paced and each message fits the plaintext limit.
- Uploads (version 3): the phone sends `upload_start`, `upload_chunk`, `upload_ack` and `upload_result` messages, and a non-empty `attachments` list, only on a session of version 3 or higher; the desktop sends `upload_ack` and `upload_result` only as answers. An upload is one attachment of one command: `upload_start { upload, command, thread, kind, name, size }` is followed by `upload_chunk { upload, offset, data }` messages, `data` being standard base64 of at most 48000 bytes (`UPLOAD_CHUNK_BYTES`) so that every frame stays under the limit. An attachment is at most 25 MiB (`MAX_UPLOAD_BYTES`). The desktop sends `upload_ack { upload, received }` after every 8th chunk (`UPLOAD_ACK_EVERY`) and `upload_result { upload, ok, error }` once, when the upload is complete or refused. The phone uploads the attachments of a command one by one, then sends the command with their ids in `attachments`. The phone paces the upload under the relay's rate limit: at most one upload frame per 50 ms, at most 32 chunks not yet acknowledged, and no image request while an upload runs.
- Backlog (version 10): the phone sends `backlog_projects_request`, `backlog_watch { project }` and `backlog_task_request { project, task }` only on a session of version 10 or higher. The desktop answers with `backlog_projects`, the task list as `backlog_list` pages (`revision`, `start`, `total`, `statuses`, `tasks`, or one page with a `problem`) that it sends again with a higher revision after each change until a `backlog_watch` with no project, and `backlog_task_detail` with the dates and text sections of one task, or a `problem`. Each task carries `rank`, its index in the desktop's manual order, and its dates in Unix seconds, so the phone sorts as the desktop does.
- `command` carries an id chosen by the phone. The desktop answers each one with `command_result`; `error` is a short text for the user when `ok` is false. A `send`, `steer` or `queue` is answered once pi has taken the message or it is in the queue, or once that has failed.
- Every message must fit the 65519-byte plaintext limit. The desktop trims what it sends.
- The desktop sends at most one push per 50 ms per phone. The relay closes a socket above 50 messages per second.

```json
{"type":"state_snapshot","content":{"seq":1,"projects":[{"id":"p1","name":"pi-gui"}],"threads":[{"id":"t1","project_id":"p1","title":"Add a banner","status":"running","stage":"build","needs_you":false}]}}
{"type":"state_change","content":{"seq":2,"base":1,"threads":[{"id":"t1","project_id":"p1","title":"Add a banner","status":"idle","needs_you":true}]}}
```

### Device registry

`DeviceRegistry` holds known device keys, revoked device keys and outstanding pairing secrets with their expiry. It serializes to JSON, so the desktop can store it. A revoked key is refused even with a valid secret; a phone that pairs again after a revoke needs a new key pair.

## Threat model

The relay is untrusted. It may be run by anyone and may be hacked. An attacker on the network or at the relay can read, drop, delay, replay, reorder and change bytes, and can open its own connections. The channel must keep message content secret and must not let such an attacker act as either peer.

Limits:

- The first handshake message has no forward secrecy against a later theft of the desktop private key. It holds only the version range, the optional phone name and, once, the pairing secret, which is used up at once. Transport messages have forward secrecy from the ephemeral keys.
- Someone who sees the QR code before the user scans it can pair first. The secret is single use with a short expiry, and the desktop should confirm each new device.
- A stolen phone key works until the desktop revokes it.
- One refused frame ends the session, so a faulty relay costs a reconnect.

### What the relay can see

- IP addresses and connection times.
- The room id and which side each socket is.
- Frame sizes and timing.
- The cleartext ephemeral key of each handshake.
- The phone id. It is a hash of the pairing secret and tells the relay nothing about the secret.
- The App Attest key id, the public key and the assertion counter of the room's last attested phone. The relay stores them (one row per room) to check the phone's later proofs. Apple gives no stable device id with them.
- It can drop, delay, replay or reorder frames.
- It can replay a phone's first handshake message. The desktop then opens a session that nobody can use (see Handshake).

### What the relay cannot see

- Any message content.
- The pairing secret and the version ranges.
- The static key of the phone.
- It cannot forge or change any frame, or replay or reorder a transport frame, without the receiver refusing it. It cannot impersonate either side.

The full threat model, with the test behind each mitigation, is in [docs/remote-threat-model.md](../../docs/remote-threat-model.md).
