## MODIFIED Requirements

### Requirement: The bridge keeps the phone's push token, sends pushes for it, and forgets it on revoke

The bridge SHALL save the token of a valid `push_registration` in the sending phone's record as `push_token`, and SHALL NOT pass the message to main. On the input `push` (thread id, title, body), when the confirmed phone has a token, it SHALL send the relay a `push` with the token, the thread id and `sealed`, the title and body sealed for that phone and thread. The `push` SHALL hold no readable title or body. Revoke SHALL delete the record and its token.

#### Scenario: A confirmed phone's token is saved and pushed, and revoke forgets it

- **WHEN** a phone with key B pairs and, while it waits for confirmation, sends `push_registration` with token T1, and main sends `push` for thread `w1:s1` with the title "Fix login" and the body "Approve the design?"
- **THEN** the bridge sends no `push` text to the relay, and the saved phones hold T1 as the awaiting record's `push_token`
- **WHEN** the user confirms the phone and main sends the same `push` again
- **THEN** the bridge sends the relay exactly one `push` text, whose keys are exactly `type` (`push`), `token` (T1), `thread` (`w1:s1`) and `sealed`
- **AND** `sealed` opens with key B for the thread `w1:s1` to the title "Fix login" and the body "Approve the design?", and the text contains neither "Fix login" nor "Approve the design?"
- **WHEN** the phone sends `push_registration` with the token `not-hex`, then with token T2, and main sends `push` for thread `w2:s2` with the title "Fix login" and the body "Approve the design?"
- **THEN** the bridge sends one `push` text with `token` T2 and `thread` `w2:s2` whose `sealed` opens with key B for the thread `w2:s2`, and no output of the bridge is a `received` message holding `push_registration`
- **WHEN** the user revokes the phone and main sends `push` for thread `w2:s2`
- **THEN** the last saved phones hold no phone record and neither T1 nor T2, and the bridge sends no `push` text after the revoke
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-node bridge a_confirmed_phones_token_is_saved_and_pushed_and_revoke_forgets_it`
