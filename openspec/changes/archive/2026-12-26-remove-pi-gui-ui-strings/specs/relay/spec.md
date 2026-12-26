## MODIFIED Requirements

### Requirement: The relay sends a desktop's push to APNs with generic text and keeps no token

On a desktop's `push`, the relay SHALL post the generic body, with no title, and the thread id to APNs, signed with an ES256 JWT that it reuses for 30 minutes, and SHALL answer `push-result` with the APNs status. A `sealed` of 1 to 3000 base64url characters SHALL be passed on unchanged with `"mutable-content":1`; any other `sealed` makes the push invalid. An invalid push SHALL reach no APNs. A phone SHALL never push. The relay SHALL neither store nor log a token, a thread id or a sealed value.

#### Scenario: A desktop's push reaches APNs as a signed request with generic text, and nothing is stored or logged

- **WHEN** a relay runs in the local Workers runtime with a throwaway P-256 key in `APNS_KEY`, key id `TESTKEY123` in `APNS_KEY_ID`, `APNS_ENVIRONMENT` `sandbox` and `APNS_ORIGIN` pointing at a local mock APNs server that answers 200 with an `apns-id` for token T and `400 {"reason":"BadDeviceToken"}` for token T2
- **AND** an authenticated desktop with a proven phone in its room sends, in order: a `push` with a random 64-character hex token T and the thread id `w1:s1`; a `push` with T, `w1:s1` and `sealed` S, a random 400-character base64url string; a `push` with a random 64-character hex token T2 and the thread id `w2:s2`; a `push` with the token `xyz`; a `push` with T, `w1:s1` and `sealed` `a+b`; and a `push` with T, `w1:s1` and a `sealed` of 3001 `A` characters; and the phone sends the first `push` text
- **THEN** the mock receives exactly three requests, the first two `POST /3/device/<T>` and the third `POST /3/device/<T2>`, all with `apns-topic` `me.kirsteins.pi`, `apns-push-type` `alert` and `apns-priority` `10`, and with the same bearer JWT, whose header is `{"alg":"ES256","kid":"TESTKEY123"}`, whose claims hold `iss` `FN5YR78T7X` and a numeric `iat`, and whose signature verifies with the throwaway public key
- **AND** the first request body is exactly `{"aps":{"alert":{"body":"A thread needs your attention."},"sound":"default"},"thread":"w1:s1"}`, the second is exactly `{"aps":{"alert":{"body":"A thread needs your attention."},"sound":"default","mutable-content":1},"thread":"w1:s1","sealed":"<S>"}`, and the third is the first with `"thread":"w2:s2"`
- **AND** the desktop gets `{"type":"push-result","status":200}` twice, then `{"type":"push-result","status":400,"reason":"BadDeviceToken"}`, then `{"type":"push-result","status":400,"reason":"invalid"}` three times, and the phone gets no `push-result`
- **AND** after the runtime stops, no file in the persist folder holds T, T2 or S as text, the bytes that T, T2 or S encode (hex for T and T2, base64url for S), or `w1:s1` or `w2:s2` as text, and the runtime's captured stdout and stderr hold none of T, T2, S, `w1:s1` and `w2:s2`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/push.test.mjs "a desktop push reaches apns as a signed request with generic text and nothing is stored or logged"`

### Requirement: The relay forwards a desktop's badge to APNs and sends silent badge and dismiss pushes

A `push` MAY carry `badge`, which the relay SHALL add inside `aps`. A `badge` message (`token`, `badge`, optional `done`) SHALL post `aps` with the badge, plus `content-available` and the `done` ids when given, as an `alert` push with priority 10. A badge outside 0 to 9999, or a `done` that is not 1 to 20 valid thread ids, SHALL reach no APNs. The relay SHALL store and log neither.

#### Scenario: A badge rides on a push, a silent push carries only the badge and the stopped threads, and invalid values reach no APNs

- **WHEN** a relay runs with APNs settings and a mock APNs server, and an authenticated desktop with a proven phone in its room sends, in order: a `push` with a random 64-character hex token T, the thread id `w1:s1`, `sealed` S (a random 400-character base64url string) and `badge` 3; a `badge` with T and `badge` 0; a `badge` with T, `badge` 2 and `done` `["w1:s1","w1:s2"]`; then a `badge` with T and each of the badges -1, 1.5, "2" and 10000; a `push` with T, `w1:s1` and `badge` -1; and a `badge` with T, `badge` 1 and each of the `done` values `[]`, `"w1:s1"`, `[5]` and 21 ids
- **THEN** the mock receives exactly three requests, all `POST /3/device/<T>` with `apns-topic` `me.kirsteins.pi`, `apns-push-type` `alert` and `apns-priority` `10`
- **AND** the first body is `{"aps":{"alert":{"body":"A thread needs your attention."},"sound":"default","mutable-content":1,"badge":3},"thread":"w1:s1","sealed":S}`, the second is `{"aps":{"badge":0}}` and the third is `{"aps":{"badge":2,"content-available":1},"done":["w1:s1","w1:s2"]}`
- **AND** the desktop gets `{"type":"push-result","status":200}` three times and then `{"type":"push-result","status":400,"reason":"invalid"}` nine times
- **AND** the relay's log output contains neither T, S nor `w1:s2`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/push.test.mjs "a badge rides on a push a silent push carries only the badge and the stopped threads and invalid values reach no apns"`
