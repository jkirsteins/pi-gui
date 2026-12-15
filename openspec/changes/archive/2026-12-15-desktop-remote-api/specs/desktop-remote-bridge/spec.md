## MODIFIED Requirements

### Requirement: A phone gets an encrypted answer from main through the relay

Main SHALL receive each message the bridge decrypts from the phone, and SHALL reach the phone only through the bridge. Main SHALL answer each `subscribe` through the phone view of the `desktop-remote-api` capability, so a profile with no threads gets `{"type":"state_snapshot","content":{"seq":1,"projects":[],"threads":[]}}` as the first answer of each phone connection.

#### Scenario: A Rust test phone pairs and gets an encrypted answer

- **WHEN** phone access is connected to a local relay, the test gets a pairing payload from main through the test hook, and the Rust test phone pairs with it and sends `subscribe` as its first frame
- **AND** the test phone then runs again with the same key, without the secret
- **THEN** each run decrypts a `state_snapshot` with `seq` 1 and no projects or threads, prints `PHONE_OK` and exits 0
- **AND** after the first run main reports the phone connected
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remote-bridge.spec.ts -g "a Rust test phone pairs and gets an encrypted answer"`
