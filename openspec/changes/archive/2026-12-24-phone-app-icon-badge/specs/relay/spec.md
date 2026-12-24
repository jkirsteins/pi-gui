## ADDED Requirements

### Requirement: The relay forwards a desktop's badge to APNs and sends silent badge and dismiss pushes

A `push` MAY carry `badge`, which the relay SHALL add inside `aps`. A `badge` message (`token`, `badge`, optional `done`) SHALL post `aps` with the badge, plus `content-available` and the `done` ids when given, as an `alert` push with priority 10. A badge outside 0 to 9999, or a `done` that is not 1 to 20 valid thread ids, SHALL reach no APNs. The relay SHALL store and log neither.

#### Scenario: A badge rides on a push, a silent push carries only the badge and the stopped threads, and invalid values reach no APNs

- **WHEN** a relay runs with APNs settings and a mock APNs server, and an authenticated desktop with a proven phone in its room sends, in order: a `push` with a random 64-character hex token T, the thread id `w1:s1`, `sealed` S (a random 400-character base64url string) and `badge` 3; a `badge` with T and `badge` 0; a `badge` with T, `badge` 2 and `done` `["w1:s1","w1:s2"]`; then a `badge` with T and each of the badges -1, 1.5, "2" and 10000; a `push` with T, `w1:s1` and `badge` -1; and a `badge` with T, `badge` 1 and each of the `done` values `[]`, `"w1:s1"`, `[5]` and 21 ids
- **THEN** the mock receives exactly three requests, all `POST /3/device/<T>` with `apns-topic` `me.kirsteins.pi`, `apns-push-type` `alert` and `apns-priority` `10`
- **AND** the first body is `{"aps":{"alert":{"title":"pi-gui","body":"A thread needs your attention."},"sound":"default","mutable-content":1,"badge":3},"thread":"w1:s1","sealed":S}`, the second is `{"aps":{"badge":0}}` and the third is `{"aps":{"badge":2,"content-available":1},"done":["w1:s1","w1:s2"]}`
- **AND** the desktop gets `{"type":"push-result","status":200}` three times and then `{"type":"push-result","status":400,"reason":"invalid"}` nine times
- **AND** the relay's log output contains neither T, S nor `w1:s2`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/push.test.mjs "a badge rides on a push a silent push carries only the badge and the stopped threads and invalid values reach no apns"`

### Requirement: Silent pushes have their own limit per room, apart from alerts

The relay SHALL allow each room a burst of 30 `badge` messages (`BADGE_BURST`), refilled at one per 10000 ms (`BADGE_REFILL_MS`). A `badge` over the limit SHALL reach no APNs, SHALL get `{"type":"push-result","status":429,"reason":"rate limited"}`, and SHALL NOT close the socket. A `badge` SHALL NOT spend from the alert limit of `push`, and a `push` SHALL NOT spend from the `badge` limit.

#### Scenario: An empty silent bucket refuses no alert, and alerts spend no silent pushes

- **WHEN** a relay runs with APNs settings and a mock APNs server, the desktop of room A sends 31 `badge` messages at once and then one `push`, and the desktop of room B sends 10 `push` messages at once, then an 11th `push`, and then one `badge`
- **THEN** room A gets 30 results with status 200, then `{"type":"push-result","status":429,"reason":"rate limited"}` for the 31st `badge`, then status 200 for its `push`, and its socket stays open
- **AND** room B gets 10 results with status 200, then the 429 `rate limited` result for its 11th `push`, then status 200 for its `badge`
- **AND** the mock receives exactly 42 requests
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/push.test.mjs "an empty silent bucket refuses no alert and alerts spend no silent pushes"`
