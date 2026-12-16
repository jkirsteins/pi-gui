## ADDED Requirements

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
