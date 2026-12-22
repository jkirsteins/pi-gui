## ADDED Requirements

### Requirement: The desktop seals a notice's title and reason for one phone

The desktop SHALL seal a notice's title and body for one paired phone and one thread id, so that only that phone can open it, and only for that thread. The key SHALL come from the two static pairing keys (X25519, then HKDF-SHA256 with the info `pi-gui-notice-v1`). The sealed value SHALL be the unpadded base64url of a random 12-byte nonce and the ChaCha20-Poly1305 output, with the thread id as associated data. A title SHALL keep at most 80 characters and a body 240; a cut one ends with `...`.

#### Scenario: A notice sealed by the desktop opens with the phone's stored pairing, and only for its thread

- **WHEN** a phone core pairs with the fake desktop and stores its pairing bytes P, and the desktop seals the title "Fix login" and the body "Approve the design?" for that phone and the thread `w1:s1` with a nonce of twelve bytes of value 1
- **THEN** the fixture `apps/ios/PiUITests/Fixtures/sealed-notice.json` holds exactly the standard base64 of P as `pairing`, `w1:s1` as `thread`, that sealed value as `sealed`, "Fix login" as `title` and "Approve the design?" as `body`
- **AND** the sealed value opens with the phone's key to that title and body, and opens to nothing for the thread `w2:s2` or with another phone's key
- **WHEN** the desktop seals a title of 100 characters and a body of 300 characters for the same phone and thread
- **THEN** it opens to a title of 80 characters and a body of 240 characters, each the first characters of the original followed by `...`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core push a_sealed_notice_matches_the_phone_fixture`
