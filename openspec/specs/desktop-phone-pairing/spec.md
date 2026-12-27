# desktop-phone-pairing Specification

## Purpose

How the desktop pairs, confirms and revokes the one phone that may use it: the one-time QR code, the "Allow this phone?" prompt, the paired phone and Revoke in Settings, the relay URL and its errors, and the saved phones file that must never be overwritten when it cannot be read.

## Requirements

### Requirement: Pair a phone shows a one-time QR code and its expiry

While phone access is on and the bridge runs, Settings SHALL show a "Pair a phone" button. It SHALL show the pairing payload as a QR code named "Pairing code", and "Expires in m:ss" counting down to the secret's expiry. The panel SHALL close once a phone that used the code awaits confirmation, and SHALL show "This code expired." and no QR code once the expiry passes. A code SHALL pair at most one phone, and none after it expires.

#### Scenario: A pairing code shows its payload and expiry and works once

- **WHEN** the app starts with phone access on and connected to a local relay, with the pairing lifetime set to 15 seconds through `PI_APP_TEST_PAIRING_TTL_MS`, and the user clicks "Pair a phone"
- **THEN** the panel shows an image named "Pairing code" and the text "Expires in 0:1" followed by one digit
- **AND** the QR code read from the panel's pixels is a text that starts with `PIR:`
- **WHEN** a Rust test phone with no name pairs with that text through the local relay and gives up after 4 seconds without a snapshot, and then a second test phone with another key pairs with the same text
- **THEN** the panel closes, the dialog "Allow this phone?" shows "Unnamed phone", and the second phone prints `PHONE_FAIL relay closed 4446 not admitted`
- **WHEN** the user clicks Decline, and the first phone connects again without the secret
- **THEN** it prints `PHONE_FAIL relay closed 4447 not paired`, and Settings shows "No phone paired"
- **WHEN** the user clicks "Pair a phone" again, the test reads the QR code, and 16 seconds pass
- **THEN** the panel shows "This code expired." and no "Pairing code" image, and a test phone that pairs with the code read before the expiry prints `PHONE_FAIL relay closed 4446 not admitted`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/phone-pairing.spec.ts -g "a pairing code shows its payload and expiry and works once"`

### Requirement: A new phone gets access only after the user allows it

When a phone awaits confirmation, every window SHALL show the dialog "Allow this phone?" with the phone's name, or "Unnamed phone" when it has none, and the buttons Allow and Decline. Allow SHALL call `confirmPhone` with that phone's key, and Decline SHALL call `revokePhone` with it. The dialog SHALL show again after a restart while the phone still awaits confirmation.

#### Scenario: A new phone gets access only after the user allows it, also across a restart

- **WHEN** phone access is connected to a local relay, the test gets a pairing payload through the test hook, and a Rust test phone pairs with it with the name N, which is "Ana's iPhone" followed by 52 copies of the character U+1F4F1 (64 characters, 116 UTF-16 code units), and waits 4 seconds for a snapshot
- **THEN** it gets no snapshot, and the window shows the dialog "Allow this phone?" with N
- **WHEN** the app quits and starts again with the same profile, and the phone connects again without the secret and waits 4 seconds
- **THEN** the dialog shows N again, and the phone gets no snapshot
- **WHEN** the user clicks Allow, and the phone connects again without the secret
- **THEN** it prints `PHONE_OK` with a `state_snapshot`, and Settings shows N with "Paired " followed by today's date as the window formats it
- **WHEN** the app quits and starts again with the same profile
- **THEN** Settings shows N, no dialog shows, and the phone connects without the secret and prints `PHONE_OK`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/phone-pairing.spec.ts -g "a new phone gets access only after the user allows it, also across a restart"`

### Requirement: Settings shows the paired phone, and Revoke cuts it off for good

While the bridge runs, Settings SHALL show the paired phone with its name, "Paired" and the pairing date, "Connected" while its session is connected or "Last seen" and the date and time otherwise, and a Revoke button. With no paired phone it SHALL show "No phone paired". Revoke SHALL call `revokePhone` with the phone's key. Main SHALL show a change of the saved phones only after it has written the change to `remote-phones.json`.

#### Scenario: Settings shows the paired phone and Revoke cuts it off for good

- **WHEN** phone access is connected to a local relay, a Rust test phone named "Work phone" in interactive mode pairs, the user allows it, and the phone subscribes
- **THEN** the phone decrypts a `state_snapshot`, and Settings shows "Work phone" with "Connected"
- **WHEN** the phone closes
- **THEN** Settings shows "Last seen" for "Work phone" and no "Connected"
- **WHEN** the phone starts again in interactive mode without the secret and subscribes, the user clicks Revoke, and a thread is then renamed
- **THEN** Settings shows "No phone paired", the phone decrypts no message after the click, and within 10 seconds of the click it prints `PHONE_FAIL relay closed 4410 dropped`
- **WHEN** the app quits and starts again with the same profile, and the phone connects without the secret
- **THEN** Settings shows "No phone paired", and the phone prints `PHONE_FAIL relay closed 4447 not paired`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/phone-pairing.spec.ts -g "settings shows the paired phone and revoke cuts it off for good"`

### Requirement: The relay URL can be changed, and an unreachable relay is shown

Settings SHALL show a "Relay URL" field and a save button, also while phone access is off. Main SHALL accept only `wss://`, or `ws://` to `localhost`, `127.0.0.1` or `[::1]`, else show "Use a wss:// relay URL. ws:// works only for this Mac.". It SHALL use only the scheme and host, show "The relay URL is too long." over 200 bytes, and restart the bridge. After two attempts fail before `ready`, the status SHALL read "Can't reach the relay. Check the relay URL." until one reaches `ready`.

#### Scenario: The relay URL can be changed and an unreachable relay is shown

- **WHEN** the app starts with a new profile and the user opens Settings > General
- **THEN** the "Relay URL" field holds `wss://pi-relay.kirsteins.me`
- **WHEN** the user saves `http://relay.example`, and then `ws://relay.example`
- **THEN** each time the section shows "Use a wss:// relay URL. ws:// works only for this Mac.", and the test hook still reports `wss://pi-relay.kirsteins.me`
- **WHEN** the user saves `wss://` followed by four labels joined by `.`, each label 42 "a" characters and the character U+00E9 (181 characters, 209 bytes as scheme and punycode host)
- **THEN** the section shows "The relay URL is too long.", and the test hook still reports `wss://pi-relay.kirsteins.me`
- **WHEN** the user saves `ws://127.0.0.1:<port>` for a port nothing listens on, and turns phone access on
- **THEN** the status reads "Can't reach the relay. Check the relay URL." within 15 seconds
- **WHEN** the user saves the local relay's URL with a space before it and `?` and a space after it
- **THEN** the status reads "Connected to relay" within 15 seconds, and a phone socket in the desktop's room gets `desktop online`
- **WHEN** the app quits and starts again with the same profile
- **THEN** the field holds exactly the local relay's URL, with no space and no `?`, and the status reads "Connected to relay"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/phone-pairing.spec.ts -g "the relay url can be changed and an unreachable relay is shown"`

#### Scenario: The relay stays unreachable until a connection reaches ready, also across a wake

- **WHEN** a bridge starts, its first connection closes before `ready`, the Mac wakes (`Resume`) while it waits to retry, the second connection closes before `ready`, the Mac wakes again, the third connection closes before `ready`, the fourth reaches `ready`, and that one is lost
- **THEN** it reports Connecting first and no other status until the second close, also on the first wake, and Unreachable on the second close
- **AND** from then until `ready` it reports no other status, also on the second wake and on the third close
- **AND** it reports Connected on `ready` and Reconnecting after the loss
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-node bridge the_relay_stays_unreachable_until_ready`

### Requirement: Saved phones survive a restart, and a file that cannot be read is never overwritten

Main SHALL keep the bridge's saved phones in `remote-phones.json` as `{"version":1,"saved":...}`, written atomically and only over a missing file or one that reads and checks. Main SHALL read only that file, never a backup, by the bridge's rules. A missing file means none. When the file does not read or check, main SHALL NOT start the bridge or write the file, and while phone access is on the status SHALL read "Saved phones can't be read. Repair or remove remote-phones.json."

#### Scenario: A saved phones file that cannot be read is never overwritten

- **WHEN** the app starts with phone access on, `remote-phones.json` holds the cut-off text `{"version":1,"saved":`, and there is no backup file
- **THEN** the status reads "Saved phones can't be read. Repair or remove remote-phones.json." within 10 seconds, no "pi-gui remote bridge" process is listed, and no "Pair a phone" button is shown
- **WHEN** the user turns the switch off and on, and the app quits
- **THEN** the status reads the same text again after the switch is on, the file's bytes are unchanged, and the profile has no other file whose name starts with `remote-phones.json`
- **WHEN** the app starts again with the file holding `{"version":2,"saved":{}}`, and then quits, and once more with the file holding `{"version":1,"saved":{"registry":{}}}`, and then quits
- **THEN** each time the status reads the same text, no "pi-gui remote bridge" process is listed, and the file's bytes are unchanged
- **WHEN** a phone P has paired and been allowed, the app quits, the test copies `remote-phones.json` to `remote-phones.json.bak`, writes the cut-off text into `remote-phones.json`, and the app starts again and quits
- **THEN** the status reads the same text, no "pi-gui remote bridge" process is listed, and the bytes of both files are unchanged
- **WHEN** the test removes `remote-phones.json`, keeps `remote-phones.json.bak`, and the app starts again
- **THEN** the status reads "Connected to relay", Settings shows "No phone paired", and P connects without the secret and prints `PHONE_FAIL handshake: Refused`
- **WHEN** the app quits, `remote-phones.json` is still missing, the test writes the cut-off text into `remote-phones.json.bak`, the app starts again, and test phone "Phone Q" pairs
- **THEN** the dialog "Allow this phone?" shows "Phone Q", and `remote-phones.json` holds Phone Q as the awaiting phone
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/phone-pairing.spec.ts -g "a saved phones file that cannot be read is never overwritten"`

### Requirement: A newly paired phone takes over the room, and Revoke drops the phone at once

While a pairing code is valid and unused, the phone whose relay id is derived from its secret SHALL reach the desktop even when another phone holds the relay room. The other phone's socket SHALL be closed with 4403 `another phone connected`. Revoke SHALL close the revoked phone's relay socket with 4410 `dropped` at once.

#### Scenario: A newly paired phone takes over the room and a revoked phone is dropped at once

- **WHEN** phone access is connected to a local relay, an interactive Rust test phone named "Phone A" pairs with the test hook's payload while no other phone is in the room, the user allows it, and it subscribes
- **THEN** Phone A decrypts a `state_snapshot`
- **WHEN** the user clicks "Pair a phone", the test reads the QR code, and an interactive test phone named "Phone B", whose relay id is derived from that code's secret, pairs with it while Phone A stays connected
- **THEN** within 10 seconds Phone A prints `PHONE_FAIL relay closed 4403 another phone connected`, and the dialog "Allow this phone?" shows "Phone B"
- **WHEN** the user clicks Allow, and Phone B subscribes
- **THEN** Phone B decrypts a `state_snapshot`, and Settings shows "Phone B" with "Connected"
- **WHEN** the user clicks Revoke
- **THEN** within 5 seconds of the click Phone B prints `PHONE_FAIL relay closed 4410 dropped`, and Settings shows "No phone paired"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/phone-pairing.spec.ts -g "a newly paired phone takes over the room and a revoked phone is dropped at once"`

### Requirement: A relay without handover support shows as out of date

When the relay's `ready` has no `version`, the phone access status SHALL read "Relay out of date. A new phone can pair only while no other phone is connected." The phone block SHALL still show, and a phone SHALL still pair while no other phone is in the room.

#### Scenario: A relay without handover support shows out of date and still pairs when the room is free

- **WHEN** the app starts with phone access on and its relay URL set to a local relay that runs the relay code of commit `72412d28`, which has no handover support
- **THEN** within 15 seconds the status reads "Relay out of date. A new phone can pair only while no other phone is connected.", and the "Pair a phone" button shows
- **WHEN** a test phone whose relay id is derived from the secret pairs with the test hook's payload while no other phone is in the room, the user allows it, and the phone connects again without the secret
- **THEN** it prints `PHONE_OK` with a `state_snapshot`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/phone-pairing.spec.ts -g "a relay without handover support shows out of date and still pairs when the room is free"`

### Requirement: A pairing code works only while its panel is on screen in this app run

A pairing code SHALL stop working when its panel goes away: on Close, when a new code replaces it, when the user leaves Settings, and when its window closes or reloads, also while the code is still being made. Each cancel SHALL end the relay's admit for that code. A code made before a quit SHALL NOT work after the app starts again. Paired, connected and awaiting phones SHALL keep working.

#### Scenario: A pairing code works only while its panel is on screen

- **WHEN** phone access is connected to a local relay, and an interactive Rust test phone "Phone A" with a random relay id pairs with the test hook's payload, the user allows it, and it subscribes and stays connected
- **AND** in Settings the user clicks "Pair a phone", the test reads code C1 from the QR code, and the user clicks Close
- **AND** the user clicks "Pair a phone", the test reads code C2, the user clicks "Pair a phone" again, and the test reads a new code C3
- **AND** the user clicks "Back to app" while C3 shows
- **AND** the user opens a second window, clicks "Pair a phone" in its Settings, the test reads code C4, and the second window closes
- **THEN** after each of these four steps, `remote-phones.json` loses the secret of the code that went away, and a test phone whose relay id is derived from that code and that pairs with it prints `PHONE_FAIL relay closed 4403 another phone connected`
- **AND** Phone A then sends `subscribe` and decrypts a `state_snapshot`, and it has printed no `PHONE_FAIL`
- **WHEN** Phone A closes, and test phones whose relay ids are derived from C1, C2, C3 and C4 pair with those codes
- **THEN** each prints `PHONE_FAIL handshake: Refused`
- **WHEN** the user clicks "Pair a phone", the test reads code C5, and test phone "Phone W", with a relay id derived from C5, pairs with it and gives up after 4 seconds
- **THEN** the panel closes, and the dialog "Allow this phone?" shows "Phone W"
- **WHEN** the user clicks Allow, and Phone W connects again without the secret
- **THEN** it prints `PHONE_OK`
- **WHEN** the test hook makes code R, the app quits, `remote-phones.json` still holds R's secret, and the app starts again with the same profile
- **THEN** the status reads "Connected to relay", and `remote-phones.json` loses R's secret
- **AND** a test phone whose relay id is derived from R and that pairs with R prints `PHONE_FAIL handshake: Refused`, and Phone W connects without the secret and prints `PHONE_OK`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/phone-pairing.spec.ts -g "a pairing code works only while its panel is on screen"`

#### Scenario: A window that reloads while a code is being made cancels that code

- **WHEN** phone access is connected to a local relay, the bridge process is paused with SIGSTOP, the user clicks "Pair a phone", the window reloads, and the bridge process resumes with SIGCONT
- **AND** the test hook then makes code R
- **THEN** Settings shows no "Pairing code" image, and within 10 seconds `remote-phones.json` holds R's secret as its only pending secret
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/phone-pairing.spec.ts -g "a window that reloads while a code is being made cancels that code"`

### Requirement: Allowing or declining a new phone ends the paired phone's access

When a phone awaits confirmation while another phone is paired, the dialog SHALL also say `It replaces "<name>". "<name>" loses access even if you decline, and must pair again.`, with the paired phone's name. Allow SHALL make the new phone the only paired phone and revoke the old one. Decline SHALL revoke both, so Settings shows "No phone paired". The relay already replaced the old phone's key, so it refuses the old phone either way.

#### Scenario: Allowing a new phone replaces the paired phone, and declining removes both

- **WHEN** phone access is connected to a local relay, test phone "Phone A" has paired, been allowed, received a snapshot and closed, and test phone "Phone B" pairs with a new payload and waits 4 seconds
- **THEN** the dialog shows "Phone B" and the text `It replaces "Phone A". "Phone A" loses access even if you decline, and must pair again.`
- **WHEN** the user clicks Decline
- **THEN** Settings shows "No phone paired", and Phone A and Phone B each connect without the secret and print `PHONE_FAIL relay closed 4447 not paired`
- **WHEN** test phone "Phone C" pairs with a new payload, the user clicks Allow, and Phone C connects again without the secret
- **THEN** Phone C prints `PHONE_OK`, and no dialog text names a replaced phone
- **WHEN** test phone "Phone D" pairs with a new payload, the dialog shows `It replaces "Phone C". "Phone C" loses access even if you decline, and must pair again.`, the user clicks Allow, and Phone D connects again without the secret
- **THEN** Phone D prints `PHONE_OK`, Settings shows "Phone D" and not "Phone C", and Phone C connects without the secret and prints `PHONE_FAIL relay closed 4447 not paired`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/phone-pairing.spec.ts -g "allowing a new phone replaces the paired phone, and declining removes both"`

### Requirement: The desktop forgets a phone the relay no longer knows

When the relay reports a known phone (in `ready` or a `known` message) that no saved phone has as its relay id, the bridge SHALL forget each saved phone that has a relay id: the record, its registry entry and its session. It SHALL NOT close the relay socket or send `drop`. Then no `push` or `badge` goes to that phone. A phone with no relay id SHALL stay. A `ready` with no `known` SHALL change nothing.

#### Scenario: A phone that unpairs while the desktop is connected disappears from Settings at once

- **WHEN** phone access is connected to a local relay, test phone "Phone A" pairs with the test hook's payload, the user allows it, and Phone A receives a snapshot and closes
- **AND** Phone A connects again without the secret and with `--unpair`
- **THEN** Phone A prints `PHONE_FAIL relay closed 4410 dropped`, and within 5 seconds Settings shows "No phone paired", and `remote-phones.json` has no paired and no awaiting phone
- **AND** Phone A then connects without the secret and prints `PHONE_FAIL relay closed 4447 not paired`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/phone-pairing.spec.ts -g "a phone that unpairs while the desktop is connected disappears from settings at once"`

#### Scenario: A phone that unpairs while the desktop is offline is forgotten on the next start

- **WHEN** phone access is connected to a local relay, test phone "Phone A" pairs, the user allows it, Phone A receives a snapshot and closes, and the app quits
- **AND** Phone A connects without the secret and with `--unpair`, and prints `PHONE_FAIL relay closed 4410 dropped`
- **AND** the app starts again with the same profile
- **THEN** within 15 seconds the status reads "Connected to relay", Settings shows "No phone paired", and `remote-phones.json` has no paired and no awaiting phone
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/phone-pairing.spec.ts -g "a phone that unpairs while the desktop is offline is forgotten on the next start"`

#### Scenario: The bridge forgets the phones the relay does not know, and then sends no push

- **WHEN** a bridge with a paired phone P (relay id `idP`, a push token and a badge count) and an awaiting phone Q (relay id `idQ`) gets `ready` with `"known":"idR"`
- **THEN** its output has a `saved` with no paired and no awaiting phone, and no text to the relay
- **AND** a following `push` input, a badge count change, and the badge timer that was armed before the `ready` send no `push` and no `badge` text
- **WHEN** a second bridge with paired phone P gets `ready` with `"known":"idP"`, and then `{"type":"known","known":null}`
- **THEN** after the `ready` it still has P, and after the `known` message its output has a `saved` with no paired phone
- **WHEN** a third bridge with paired phone P (relay id `idP`) has an open session with P that has decrypted a message, and gets `{"type":"known","known":null}`
- **THEN** its output has `Phone` with `connected` false, a `saved` with no paired phone, and no `Close`, no `Connect` and no text to the relay
- **WHEN** a fourth bridge with paired phone P with no relay id and awaiting phone Q (relay id `idQ`), whose registry knows both, gets `ready` with `"known":null`
- **THEN** its output has a `saved` that still has P as the paired phone, no awaiting phone, and a registry that still knows P and no longer knows Q
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-node bridge a_phone_the_relay_does_not_know_is_forgotten_and_gets_no_push`

#### Scenario: The bridge keeps its phones when the relay knows one of them, does not report, or the phone has no relay id

- **WHEN** a bridge with paired phone P (relay id `idP`) and awaiting phone Q (relay id `idQ`) gets `ready` with `"known":"idQ"`
- **AND** a bridge with paired phone P gets `{"type":"ready","phone":false,"version":2}` with no `known` field, and another gets `ready` with no `version` and no `known`
- **AND** a bridge with a paired phone that has no relay id gets `ready` with `"known":null`
- **THEN** none of these bridges outputs a `saved` or a `drop`, and each still has its phones
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-node bridge the_bridge_keeps_phones_the_relay_knows_or_does_not_report`
