## ADDED Requirements

### Requirement: The relay sends a desktop's push to APNs with generic text and keeps no token

On a `push` control message from an authenticated desktop, the relay SHALL post a notification with fixed generic text and the thread id to APNs, signed with an ES256 JWT that it reuses for 30 minutes, and SHALL answer with `push-result` and the APNs status. An invalid push SHALL reach no APNs. A phone SHALL never push. The relay SHALL store no token and no thread id, and SHALL write neither to its log output.

#### Scenario: A desktop's push reaches APNs as a signed request with generic text, and nothing is stored or logged

- **WHEN** a relay runs in the local Workers runtime with a throwaway P-256 key in `APNS_KEY`, key id `TESTKEY123` in `APNS_KEY_ID`, `APNS_ENVIRONMENT` `sandbox` and `APNS_ORIGIN` pointing at a local mock APNs server that answers 200 with an `apns-id` for token T and `400 {"reason":"BadDeviceToken"}` for token T2, and an authenticated desktop with a proven phone in its room sends two `push` messages with a random 64-character hex token T and the thread id `w1:s1`, then one with a random 64-character hex token T2 and the thread id `w2:s2`, then one with the token `xyz`, and the phone sends the first `push` text
- **THEN** the mock receives exactly three requests, the first two `POST /3/device/<T>` and the third `POST /3/device/<T2>`, all with `apns-topic` `me.kirsteins.pi`, `apns-push-type` `alert` and `apns-priority` `10`, and with the same bearer JWT, whose header is `{"alg":"ES256","kid":"TESTKEY123"}`, whose claims hold `iss` `FN5YR78T7X` and a numeric `iat`, and whose signature verifies with the throwaway public key
- **AND** the first two request bodies are exactly `{"aps":{"alert":{"title":"pi-gui","body":"A thread needs your attention."},"sound":"default"},"thread":"w1:s1"}`, and the third is the same with `"thread":"w2:s2"`
- **AND** the desktop gets `{"type":"push-result","status":200}` twice, then `{"type":"push-result","status":400,"reason":"BadDeviceToken"}`, then `{"type":"push-result","status":400,"reason":"invalid"}`, and the phone gets no `push-result`
- **AND** after the runtime stops, no file in the persist folder holds T or T2, as text or as raw bytes, and the runtime's captured stdout and stderr hold none of T, T2, `w1:s1` and `w2:s2`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/push.test.mjs "a desktop push reaches apns as a signed request with generic text and nothing is stored or logged"`

### Requirement: The relay limits pushes per room

The relay SHALL allow each room a burst of 10 pushes (`PUSH_BURST`), refilled at one push per 60000 ms (`PUSH_REFILL_MS`). A `push` over the limit SHALL reach no APNs, SHALL get `{"type":"push-result","status":429,"reason":"rate limited"}`, and SHALL NOT close the socket. The limit SHALL belong to the room, so a new desktop socket of the same room goes on with the same bucket. Another room SHALL have its own bucket.

#### Scenario: The eleventh push of a room is refused and another room still pushes

- **WHEN** a relay runs with APNs settings and a mock APNs server, the desktop of room A sends 11 `push` messages at once, then connects again with a new socket and sends one more, and the desktop of room B sends one
- **THEN** the mock receives exactly 11 requests: 10 for room A and 1 for room B
- **AND** room A's desktop gets 10 results with status 200 and then `{"type":"push-result","status":429,"reason":"rate limited"}` for the 11th, its socket stays open, and its new socket gets `{"type":"push-result","status":429,"reason":"rate limited"}` for its push
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/push.test.mjs "the eleventh push of a room is refused and another room still pushes"`

### Requirement: APNs settings come from Worker secrets, and the environment is a setting

The relay SHALL read the APNs key, its id and the environment from the Worker secrets `APNS_KEY`, `APNS_KEY_ID` and `APNS_ENVIRONMENT`. `production` SHALL select `https://api.push.apple.com` and `sandbox` SHALL select `https://api.sandbox.push.apple.com`. `APNS_ORIGIN`, set only by tests, SHALL replace the origin. With a setting missing or invalid, `apnsSettings` SHALL return undefined, which turns push off.

#### Scenario: The environment setting picks the APNs host, and a missing setting turns push off

- **WHEN** `apnsSettings` from `apps/relay/src/push.ts` is called with a key, a key id and `APNS_ENVIRONMENT` `production`, then `sandbox`, then `staging`, then with `production` and `APNS_ORIGIN` `http://127.0.0.1:9`, then with no key, then with no key id
- **THEN** it returns the origin `https://api.push.apple.com`, then `https://api.sandbox.push.apple.com`, then undefined, then `http://127.0.0.1:9`, then undefined, then undefined
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/push.test.mjs "the environment setting picks the apns host and a missing setting turns push off"`
